"use server";

import { randomUUID } from "crypto";
import { requireAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import {
    ALLOWED_EXTENSIONS,
    MAX_FILE_SIZE,
    canGenerateActivitiesForAssessmentRound,
} from "./constants";
import { getWorksheetUploadRejection } from "./worksheet-upload-guard";
import {
    deleteWorksheetRecord,
    replayWorksheetUpload,
    saveWorksheetUpload,
    toUploadRejectionResult,
    type WorksheetFile,
    type WorksheetUploadRequest,
} from "./worksheet-persistence";
import { validateFileSignature } from "@/lib/utils/file-signature";
import { revalidateAnalyticsCache } from "@/lib/actions/analytics/cache";
import type { UploadWorksheetResult } from "./types";
import { logError } from "@/lib/utils/logging";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import {
    MAX_IMAGE_UPLOAD_INPUT_SIZE,
    MAX_IMAGE_UPLOAD_INPUT_SIZE_MB,
    MAX_IMAGE_UPLOAD_SIZE_MB,
} from "@/lib/constants/image-upload";
import {
    buildWorksheetFilePath,
    buildWorksheetFileUrl,
    extractWorksheetFileName,
} from "@/lib/constants/uploads";
import {
    compressWorksheetImageBuffer,
    isSupportedWorksheetImageExtension,
} from "@/lib/utils/server-image-compression";
import { verifyStudentActivityAccess } from "./access";
import { acquireRedisLock, releaseRedisLock } from "@/lib/cache/redis-lock";
import { runSerializableTransaction } from "@/lib/utils/serializable-transaction";
import { getUploadRequestId } from "@/lib/validations/upload.validation";
import { canMutatePhqContext } from "@/lib/actions/care-record-current-policy";
import { revalidateCommitted } from "@/lib/actions/post-commit-revalidation";
import {
    persistUploadCandidate,
    writeUploadCandidate,
    type UploadCandidate,
} from "@/lib/services/upload-candidate";

const MAX_WORKSHEET_SAVE_ATTEMPTS = 5;
const WORKSHEET_UPLOAD_LOCK_TTL_SECONDS = 90;

class UploadWorksheetError extends Error {
    constructor(
        public readonly code:
            | "UPLOAD_IMAGE_COMPRESSION_FAILED"
            | "UPLOAD_FILE_WRITE_FAILED"
            | "UPLOAD_DB_FAILED",
        message: string,
        options?: { cause?: unknown },
    ) {
        super(message);
        this.name = "UploadWorksheetError";
        if (options?.cause !== undefined) {
            this.cause = options.cause;
        }
    }
}

function getValidExtension(fileName: string): string | null {
    const parts = fileName.split(".");
    if (parts.length < 2) {
        return null;
    }

    const ext = parts.pop()?.toLowerCase() ?? "";
    return ALLOWED_EXTENSIONS.has(ext) ? ext : null;
}

function createWorksheetUploadLockKey(activityProgressId: string): string {
    return `lock:worksheet-upload:${activityProgressId}`;
}

async function findStoredWorksheet(
    request: WorksheetUploadRequest,
): Promise<UploadWorksheetResult | null> {
    const replayed = await runSerializableTransaction((tx) =>
        replayWorksheetUpload(tx, request),
    );
    return replayed?.result ?? null;
}

/** Writes the processed file outside any transaction, then records it. */
async function storeWorksheet(
    request: WorksheetUploadRequest,
    content: Buffer<ArrayBufferLike>,
    extension: string,
    metadata: Pick<WorksheetFile, "fileName" | "fileType">,
): Promise<UploadWorksheetResult> {
    const storedName = `${randomUUID()}.${extension}`;
    const candidate: UploadCandidate = {
        filePath: buildWorksheetFilePath(storedName),
        fileUrl: buildWorksheetFileUrl(storedName),
    };
    try {
        await writeUploadCandidate(candidate, content);
    } catch (error) {
        throw new UploadWorksheetError(
            "UPLOAD_FILE_WRITE_FAILED",
            "ไม่สามารถบันทึกไฟล์ได้ กรุณาลองใหม่อีกครั้ง",
            { cause: error },
        );
    }

    const file: WorksheetFile = {
        ...metadata,
        fileUrl: candidate.fileUrl,
        fileSize: content.length,
    };
    try {
        const persisted = await persistUploadCandidate<UploadWorksheetResult>(candidate, {
            save: (tx) => saveWorksheetUpload(tx, request, file),
            replay: (tx) => replayWorksheetUpload(tx, request),
            findStoredFileUrl: async () => {
                const upload = await prisma.worksheetUpload.findUnique({
                    where: { idempotencyKey: request.idempotencyKey },
                    select: { fileUrl: true },
                });
                return upload?.fileUrl ?? null;
            },
            slotFields: ["activityProgressId", "worksheetNumber"],
            maxAttempts: MAX_WORKSHEET_SAVE_ATTEMPTS,
        });
        if (persisted.status === "settled") return persisted.result;
    } catch (error) {
        throw new UploadWorksheetError(
            "UPLOAD_DB_FAILED",
            "ไม่สามารถบันทึกข้อมูลไฟล์ได้ กรุณาลองใหม่อีกครั้ง",
            { cause: error },
        );
    }
    return {
        success: false,
        message: ERROR_MESSAGES.upload.unconfirmed,
        error: "UPLOAD_UNCONFIRMED",
        retryable: true,
        refreshRequired: true,
    };
}

async function withWorksheetUploadLock(
    activityProgressId: string,
    callback: () => Promise<UploadWorksheetResult>,
): Promise<UploadWorksheetResult> {
    const lockResult = await acquireRedisLock(
        createWorksheetUploadLockKey(activityProgressId),
        WORKSHEET_UPLOAD_LOCK_TTL_SECONDS,
    );

    if (lockResult.status === "contended") {
        return {
            success: false,
            message: "มีการอัปโหลดใบงานนี้อยู่ กรุณารอสักครู่แล้วลองใหม่",
            error: "UPLOAD_IN_PROGRESS",
            retryable: true,
        };
    }

    if (lockResult.status === "unavailable") {
        logError(
            "Worksheet upload lock unavailable; using database-safe fallback:",
            new Error(lockResult.reason),
        );
        return callback();
    }

    try {
        return await callback();
    } finally {
        await releaseRedisLock(lockResult.lock);
    }
}

export async function uploadWorksheet(
    activityProgressId: string,
    formData: FormData,
): Promise<UploadWorksheetResult> {
    try {
        const session = await requireAuth();

        // system_admin เป็น readonly — ไม่สามารถอัปโหลดใบงานได้
        if (session.user.role === "system_admin") {
            return {
                success: false,
                message: ERROR_MESSAGES.role.systemAdminUploadWorksheet,
                error: "UPLOAD_ACCESS_DENIED",
            };
        }

        const idempotencyKey = getUploadRequestId(formData);
        if (!idempotencyKey) {
            return {
                success: false,
                message: "คำขออัปโหลดไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง",
                error: "UPLOAD_REQUEST_ID_INVALID",
            };
        }

        const file = formData.get("file") as File;
        if (!file) {
            return {
                success: false,
                message: "ไม่พบไฟล์ใบงาน",
                error: "UPLOAD_FILE_MISSING",
            };
        }
        if (file.size > MAX_IMAGE_UPLOAD_INPUT_SIZE) {
            return {
                success: false,
                message: `ไฟล์ต้นฉบับใหญ่เกินไป (สูงสุด ${MAX_IMAGE_UPLOAD_INPUT_SIZE_MB}MB)`,
                error: "UPLOAD_FILE_TOO_LARGE",
            };
        }

        // Validate file extension (whitelist only)
        const ext = getValidExtension(file.name);
        if (!ext) {
            return {
                success: false,
                message:
                    "นามสกุลไฟล์ไม่ถูกต้อง (รองรับ .jpg, .jpeg, .png เท่านั้น)",
                error: "UPLOAD_INVALID_EXTENSION",
            };
        }

        // Authorize and reject stale activity state before the costly file processing.
        const activityProgress = await prisma.activityProgress.findUnique({
            where: { id: activityProgressId },
            include: {
                student: {
                    select: {
                        id: true,
                        schoolId: true,
                        class: true,
                    },
                },
                worksheetUploads: {
                    select: { id: true, worksheetNumber: true },
                },
                phqResult: {
                    select: { assessmentRound: true },
                },
            },
        });

        if (!activityProgress) {
            return {
                success: false,
                message: "ไม่พบข้อมูลกิจกรรม",
                error: "UPLOAD_ACTIVITY_NOT_FOUND",
            };
        }

        const { allowed, error } = await verifyStudentActivityAccess(
            activityProgress.student.id,
            session.user.id,
            session.user.role,
            "manage",
        );

        if (!allowed) {
            return {
                success: false,
                message: error || "ไม่มีสิทธิ์เข้าถึงข้อมูลนี้",
                error: "UPLOAD_ACCESS_DENIED",
            };
        }

        if (
            !canGenerateActivitiesForAssessmentRound(
                activityProgress.phqResult.assessmentRound,
            )
        ) {
            return {
                success: false,
                message: ERROR_MESSAGES.activity.roundOneOnly,
                error: "UPLOAD_ACCESS_DENIED",
            };
        }

        const isCurrentContext = await canMutatePhqContext(
            activityProgress.student.id,
            activityProgress.phqResultId,
        );
        if (!isCurrentContext) {
            return {
                success: false,
                message: ERROR_MESSAGES.activity.latestOnly,
                error: "UPLOAD_ACCESS_DENIED",
            };
        }

        const request: WorksheetUploadRequest = {
            activityProgressId,
            idempotencyKey,
            actor: { id: session.user.id, role: session.user.role },
        };
        const existingUpload = await findStoredWorksheet(request);
        if (existingUpload) {
            return existingUpload;
        }

        const preUploadRejection = getWorksheetUploadRejection(
            activityProgress,
            activityProgress.worksheetUploads.length,
        );
        if (preUploadRejection) {
            return toUploadRejectionResult(preUploadRejection);
        }

        // Read file content
        const bytes = await file.arrayBuffer();
        let buffer: Buffer<ArrayBufferLike> = Buffer.from(bytes);
        let outputExt = ext;
        let outputFileType = file.type;

        // Validate file signature (magic number) to prevent extension spoofing
        if (!validateFileSignature(buffer, ext)) {
            return {
                success: false,
                message:
                    "เนื้อหาไฟล์ไม่ตรงกับนามสกุล กรุณาอัปโหลดไฟล์ที่ถูกต้อง",
                error: "UPLOAD_SIGNATURE_MISMATCH",
            };
        }

        // Enforce server-side compression for worksheet images.
        // If compression fails, reject to keep storage quality policy deterministic.
        if (!isSupportedWorksheetImageExtension(ext)) {
            return {
                success: false,
                message: "นามสกุลไฟล์รูปภาพไม่ถูกต้อง",
                error: "UPLOAD_INVALID_EXTENSION",
            };
        }
        try {
            const compressed = await compressWorksheetImageBuffer(buffer, ext);
            buffer = compressed.buffer;
            outputExt = compressed.extension;
            outputFileType = compressed.mimeType;
        } catch (error) {
            throw new UploadWorksheetError(
                "UPLOAD_IMAGE_COMPRESSION_FAILED",
                "ไม่สามารถบีบอัดรูปภาพได้ กรุณาเลือกรูปอื่นแล้วลองใหม่",
                { cause: error },
            );
        }

        // Validate compressed output size
        if (buffer.length > MAX_FILE_SIZE) {
            return {
                success: false,
                message: `ไฟล์ใหญ่เกินไปหลังบีบอัด (สูงสุด ${MAX_IMAGE_UPLOAD_SIZE_MB}MB)`,
                error: "UPLOAD_FILE_TOO_LARGE",
            };
        }

        // Awaited so errors thrown inside the lock reach the catch below and map to a result.
        return await withWorksheetUploadLock(activityProgressId, async () => {
            const uploadAfterLock = await findStoredWorksheet(request);
            if (uploadAfterLock) {
                return uploadAfterLock;
            }

            return storeWorksheet(request, buffer, outputExt, {
                fileName: file.name,
                fileType: outputFileType,
            });
        });
    } catch (error) {
        logError("Error uploading worksheet:", error);
        if (error instanceof UploadWorksheetError) {
            return {
                success: false,
                message: error.message,
                error: error.code,
                retryable: error.code !== "UPLOAD_IMAGE_COMPRESSION_FAILED",
            };
        }

        return {
            success: false,
            message: "เกิดข้อผิดพลาดในการอัปโหลดใบงาน",
            error: "UPLOAD_UNKNOWN_ERROR",
            retryable: true,
        };
    }
}

/**
 * ลบไฟล์ใบงานที่อัปโหลดแล้ว
 */
export async function deleteWorksheetUpload(
    uploadId: string,
): Promise<{ success: boolean; message: string }> {
    try {
        const session = await requireAuth();

        if (session.user.role === "system_admin") {
            return {
                success: false,
                message: ERROR_MESSAGES.role.systemAdminDeleteWorksheet,
            };
        }

        // Find the upload with its related data
        const upload = await prisma.worksheetUpload.findUnique({
            where: { id: uploadId },
            include: {
                activityProgress: {
                    include: {
                        student: {
                            select: {
                                id: true,
                                schoolId: true,
                                class: true,
                            },
                        },
                        phqResult: {
                            select: { assessmentRound: true },
                        },
                    },
                },
            },
        });

        if (!upload) {
            return { success: false, message: "ไม่พบไฟล์ที่ต้องการลบ" };
        }

        const { allowed, error } = await verifyStudentActivityAccess(
            upload.activityProgress.student.id,
            session.user.id,
            session.user.role,
            "manage",
        );

        if (!allowed) {
            return {
                success: false,
                message: error || "ไม่มีสิทธิ์ลบไฟล์นี้",
            };
        }

        if (
            !canGenerateActivitiesForAssessmentRound(
                upload.activityProgress.phqResult.assessmentRound,
            )
        ) {
            return {
                success: false,
                message: ERROR_MESSAGES.activity.roundOneOnly,
            };
        }

        const activityProgress = upload.activityProgress;
        const isCurrentContext = await canMutatePhqContext(
            activityProgress.student.id,
            activityProgress.phqResultId,
        );
        if (!isCurrentContext) {
            return {
                success: false,
                message: ERROR_MESSAGES.activity.latestOnly,
            };
        }

        if (!extractWorksheetFileName(upload.fileUrl)) {
            return { success: false, message: "ไม่พบไฟล์ที่ต้องการลบ" };
        }

        const result = await runSerializableTransaction((tx) =>
            deleteWorksheetRecord(tx, uploadId, {
                id: session.user.id,
                role: session.user.role,
            }),
        );
        if (!result.deleted) {
            return { success: false, message: result.message };
        }

        await revalidateCommitted("Worksheet deletion", [
            () => revalidateAnalyticsCache(activityProgress.student.schoolId),
        ]);

        return { success: true, message: "ลบไฟล์สำเร็จ" };
    } catch (error) {
        logError("Error deleting worksheet:", error);
        return { success: false, message: "เกิดข้อผิดพลาดในการลบไฟล์" };
    }
}
