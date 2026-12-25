/**
 * Server Actions for Home Visit Photo uploads
 * อัปโหลดและลบรูปภาพการเยี่ยมบ้าน
 *
 * Reuses existing patterns from file-utils.ts:
 * - File signature (magic bytes) validation
 * - Secure storage in .data/uploads/ (not public/)
 * - Authenticated serving via /api/uploads/ route
 */

"use server";

import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/database/prisma";
import { randomUUID } from "crypto";
import { join } from "path";
import { validateFileSignature } from "@/lib/utils/file-signature";
import { revalidatePath } from "next/cache";
import { logError } from "@/lib/utils/logging";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import {
    MAX_IMAGE_UPLOAD_INPUT_SIZE,
    MAX_IMAGE_UPLOAD_INPUT_SIZE_MB,
    MAX_IMAGE_UPLOAD_SIZE,
    MAX_IMAGE_UPLOAD_SIZE_MB,
} from "@/lib/constants/image-upload";
import {
    compressWorksheetImageBuffer,
    isSupportedWorksheetImageExtension,
} from "@/lib/utils/server-image-compression";
import { acquireRedisLock, releaseRedisLock } from "@/lib/cache/redis-lock";
import { getUploadRequestId } from "@/lib/validations/upload.validation";
import {
    authorizeHomeVisitPhotoChange,
    deleteHomeVisitPhotoRecord,
    MAX_PHOTOS_PER_VISIT,
    replayHomeVisitPhoto,
    saveHomeVisitPhoto,
    type HomeVisitPhotoFile,
    type HomeVisitPhotoRequest,
} from "@/lib/actions/home-visit-photo-persistence";
import { revalidateCommitted } from "@/lib/actions/post-commit-revalidation";
import {
    persistUploadCandidate,
    writeUploadCandidate,
    type UploadCandidate,
} from "@/lib/services/upload-candidate";
import { runSerializableTransaction } from "@/lib/utils/serializable-transaction";

/** Allowed image extensions for home visit photos */
const ALLOWED_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png"]);

/** Maximum file size after compression */
const MAX_FILE_SIZE = MAX_IMAGE_UPLOAD_SIZE;

const MAX_PHOTO_SAVE_ATTEMPTS = MAX_PHOTOS_PER_VISIT + 1;
const HOME_VISIT_UPLOAD_LOCK_TTL_SECONDS = 90;

export interface HomeVisitPhotoUploadResult {
    success: boolean;
    message: string;
    error?:
        | "UPLOAD_UNAUTHORIZED"
        | "UPLOAD_REQUEST_ID_INVALID"
        | "UPLOAD_REQUEST_DELETED"
        | "UPLOAD_FILE_MISSING"
        | "UPLOAD_FILE_TOO_LARGE"
        | "UPLOAD_INVALID_EXTENSION"
        | "UPLOAD_SIGNATURE_MISMATCH"
        | "UPLOAD_NOT_FOUND"
        | "UPLOAD_ACCESS_DENIED"
        | "UPLOAD_LIMIT_REACHED"
        | "UPLOAD_IN_PROGRESS"
        | "UPLOAD_IMAGE_COMPRESSION_FAILED"
        | "UPLOAD_UNCONFIRMED"
        | "UPLOAD_UNKNOWN_ERROR";
    retryable?: boolean;
    /** The visit changed since the page loaded; the client should resync. */
    refreshRequired?: boolean;
    photo?: { id: string; fileUrl: string; fileName: string };
}

function getValidExtension(fileName: string): string | null {
    const parts = fileName.split(".");
    if (parts.length < 2) {
        return null;
    }

    const ext = parts.pop()?.toLowerCase() ?? "";
    return ALLOWED_IMAGE_EXTENSIONS.has(ext) ? ext : null;
}

function createHomeVisitPhotoLockKey(homeVisitId: string): string {
    return `lock:home-visit-photo-upload:${homeVisitId}`;
}

async function withHomeVisitPhotoLock(
    homeVisitId: string,
    callback: () => Promise<HomeVisitPhotoUploadResult>,
): Promise<HomeVisitPhotoUploadResult> {
    const lockResult = await acquireRedisLock(
        createHomeVisitPhotoLockKey(homeVisitId),
        HOME_VISIT_UPLOAD_LOCK_TTL_SECONDS,
    );
    if (lockResult.status === "contended") {
        return {
            success: false,
            message: "มีการอัปโหลดรูปภาพนี้อยู่ กรุณารอสักครู่แล้วลองใหม่",
            error: "UPLOAD_IN_PROGRESS",
            retryable: true,
        };
    }

    if (lockResult.status === "unavailable") {
        logError(
            "Home visit photo upload lock unavailable; using database-safe fallback:",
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

async function findStoredPhoto(
    request: HomeVisitPhotoRequest,
): Promise<HomeVisitPhotoUploadResult | null> {
    const replayed = await runSerializableTransaction((tx) =>
        replayHomeVisitPhoto(tx, request),
    );
    return replayed?.result ?? null;
}

/** Writes the processed photo outside any transaction, then records it. */
async function storePhoto(
    request: HomeVisitPhotoRequest,
    content: Buffer<ArrayBufferLike>,
    extension: string,
    metadata: Pick<HomeVisitPhotoFile, "fileName" | "fileType">,
): Promise<HomeVisitPhotoUploadResult> {
    const storedName = `${randomUUID()}.${extension}`;
    const candidate: UploadCandidate = {
        filePath: join(process.cwd(), ".data", "uploads", "home-visits", storedName),
        fileUrl: `/api/uploads/home-visits/${storedName}`,
    };
    await writeUploadCandidate(candidate, content);

    const file: HomeVisitPhotoFile = {
        ...metadata,
        fileUrl: candidate.fileUrl,
        fileSize: content.length,
    };
    const persisted = await persistUploadCandidate<HomeVisitPhotoUploadResult>(candidate, {
        save: (tx) => saveHomeVisitPhoto(tx, request, file),
        replay: (tx) => replayHomeVisitPhoto(tx, request),
        findStoredFileUrl: async () => {
            const photo = await prisma.homeVisitPhoto.findUnique({
                where: { idempotencyKey: request.idempotencyKey },
                select: { fileUrl: true },
            });
            return photo?.fileUrl ?? null;
        },
        slotFields: ["homeVisitId", "slot"],
        maxAttempts: MAX_PHOTO_SAVE_ATTEMPTS,
    });
    return persisted.status === "settled"
        ? persisted.result
        : {
              success: false,
              message: ERROR_MESSAGES.upload.unconfirmed,
              error: "UPLOAD_UNCONFIRMED",
              retryable: true,
          };
}

/**
 * Upload a photo for a home visit
 */
export async function uploadHomeVisitPhoto(
    homeVisitId: string,
    formData: FormData,
): Promise<HomeVisitPhotoUploadResult> {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return {
                success: false,
                message: "ไม่อนุญาตให้เข้าถึง",
                error: "UPLOAD_UNAUTHORIZED",
            };
        }

        if (session.user.role === "system_admin") {
            return {
                success: false,
                message: ERROR_MESSAGES.role.systemAdminReadonly("อัปโหลดรูปภาพ"),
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
                message: "ไม่พบไฟล์",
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

        // Validate file extension (images only)
        const ext = getValidExtension(file.name);
        if (!ext) {
            return {
                success: false,
                message: "รองรับไฟล์รูปภาพ .jpg, .jpeg, .png เท่านั้น",
                error: "UPLOAD_INVALID_EXTENSION",
            };
        }

        // Read file content
        const bytes = await file.arrayBuffer();
        let buffer: Buffer<ArrayBufferLike> = Buffer.from(bytes);
        let outputExt = ext;
        let outputMimeType = file.type;

        // Validate file signature (magic number)
        if (!validateFileSignature(buffer, ext)) {
            return {
                success: false,
                message:
                    "เนื้อหาไฟล์ไม่ตรงกับนามสกุล กรุณาอัปโหลดไฟล์ที่ถูกต้อง",
                error: "UPLOAD_SIGNATURE_MISMATCH",
            };
        }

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
            outputMimeType = compressed.mimeType;
        } catch (error) {
            logError("Home visit image compression failed:", error);
            return {
                success: false,
                message: "ไม่สามารถบีบอัดรูปภาพได้ กรุณาเลือกรูปอื่นแล้วลองใหม่",
                error: "UPLOAD_IMAGE_COMPRESSION_FAILED",
            };
        }

        if (buffer.length > MAX_FILE_SIZE) {
            return {
                success: false,
                message: `ไฟล์ใหญ่เกินไปหลังบีบอัด (สูงสุด ${MAX_IMAGE_UPLOAD_SIZE_MB}MB)`,
                error: "UPLOAD_FILE_TOO_LARGE",
            };
        }

        const access = await authorizeHomeVisitPhotoChange(
            prisma,
            homeVisitId,
            session.user.id,
        );
        if (!access.allowed) {
            return { success: false, message: access.message, error: access.code };
        }

        const request: HomeVisitPhotoRequest = {
            homeVisitId,
            idempotencyKey,
            actorId: session.user.id,
        };
        const existingPhoto = await findStoredPhoto(request);
        if (existingPhoto) {
            return existingPhoto;
        }

        // Awaited so errors thrown inside the lock reach the catch below and map to a result.
        const result = await withHomeVisitPhotoLock(
            homeVisitId,
            async () =>
                (await findStoredPhoto(request)) ??
                storePhoto(request, buffer, outputExt, {
                    fileName: file.name,
                    fileType: outputMimeType,
                }),
        );
        if (result.success) {
            await revalidateCommitted("Home visit photo upload", [
                () => revalidatePath(`/students/${access.studentId}`),
            ]);
        }
        return result;
    } catch (error) {
        logError("Error uploading home visit photo:", error);
        return {
            success: false,
            message: "เกิดข้อผิดพลาดในการอัปโหลดรูปภาพ",
            error: "UPLOAD_UNKNOWN_ERROR",
            retryable: true,
        };
    }
}

/**
 * Delete a home visit photo
 */
export async function deleteHomeVisitPhoto(
    photoId: string,
): Promise<{ success: boolean; message: string }> {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return { success: false, message: "ไม่อนุญาตให้เข้าถึง" };
        }

        if (session.user.role === "system_admin") {
            return {
                success: false,
                message: ERROR_MESSAGES.role.systemAdminReadonly("ลบรูปภาพ"),
            };
        }

        const actorId = session.user.id;
        const result = await runSerializableTransaction((tx) =>
            deleteHomeVisitPhotoRecord(tx, photoId, actorId),
        );
        if (!result.deleted) {
            return { success: false, message: result.message };
        }

        await revalidateCommitted("Home visit photo deletion", [
            () => revalidatePath(`/students/${result.studentId}`),
        ]);

        return { success: true, message: "ลบรูปภาพสำเร็จ" };
    } catch (error) {
        logError("Error deleting home visit photo:", error);
        return { success: false, message: "เกิดข้อผิดพลาดในการลบรูปภาพ" };
    }
}

