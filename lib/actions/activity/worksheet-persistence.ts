import type { Prisma } from "@prisma/client";
import { canMutatePhqContext } from "@/lib/actions/care-record-current-policy";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import type { UploadOutcome } from "@/lib/services/upload-candidate";
import {
    DELETED_REQUEST_REJECTION,
    isUploadRequestDeleted,
    recordUploadDeletion,
} from "@/lib/services/upload-deletion";
import type { UserRole } from "@/types/auth.types";
import { verifyStudentActivityAccess } from "./access";
import {
    canGenerateActivitiesForAssessmentRound,
    getRequiredWorksheetCount,
} from "./constants";
import type { UploadWorksheetResult } from "./types";
import {
    getWorksheetUploadRejection,
    type WorksheetUploadRejection,
} from "./worksheet-upload-guard";

export interface WorksheetActor {
    id: string;
    role: UserRole;
}

export interface WorksheetUploadRequest {
    activityProgressId: string;
    idempotencyKey: string;
    actor: WorksheetActor;
}

export interface WorksheetFile {
    fileName: string;
    fileUrl: string;
    fileType: string;
    fileSize: number;
}

const ACTIVITY_SELECT = {
    id: true,
    studentId: true,
    phqResultId: true,
    activityNumber: true,
    status: true,
    phqResult: { select: { assessmentRound: true } },
} satisfies Prisma.ActivityProgressSelect;

type WorksheetActivity = Prisma.ActivityProgressGetPayload<{
    select: typeof ACTIVITY_SELECT;
}>;

type WorksheetActivityAccess =
    | { allowed: true; activity: WorksheetActivity }
    | {
          allowed: false;
          code: "UPLOAD_ACTIVITY_NOT_FOUND" | "UPLOAD_ACCESS_DENIED";
          message: string;
      };

/**
 * Decides from the transaction's own snapshot whether the actor may change this
 * activity's worksheets. Callers repeat it on every attempt because access may
 * have changed while the file was being processed or a transaction retried.
 */
export async function authorizeWorksheetChange(
    tx: Prisma.TransactionClient,
    activityProgressId: string,
    actor: WorksheetActor,
): Promise<WorksheetActivityAccess> {
    const activity = await tx.activityProgress.findUnique({
        where: { id: activityProgressId },
        select: ACTIVITY_SELECT,
    });
    if (!activity) {
        return {
            allowed: false,
            code: "UPLOAD_ACTIVITY_NOT_FOUND",
            message: "ไม่พบข้อมูลกิจกรรม",
        };
    }

    const deny = (message: string): WorksheetActivityAccess => ({
        allowed: false,
        code: "UPLOAD_ACCESS_DENIED",
        message,
    });
    const access = await verifyStudentActivityAccess(
        activity.studentId,
        actor.id,
        actor.role,
        "manage",
        tx,
    );
    if (!access.allowed) return deny(access.error || "ไม่มีสิทธิ์เข้าถึงข้อมูลนี้");
    if (!canGenerateActivitiesForAssessmentRound(activity.phqResult.assessmentRound)) {
        return deny(ERROR_MESSAGES.activity.roundOneOnly);
    }
    if (!(await canMutatePhqContext(activity.studentId, activity.phqResultId, tx))) {
        return deny(ERROR_MESSAGES.activity.latestOnly);
    }
    return { allowed: true, activity };
}

export function toUploadRejectionResult(
    rejection: WorksheetUploadRejection,
): UploadWorksheetResult {
    return {
        success: false,
        message: rejection.message,
        error: rejection.code,
        retryable: false,
        refreshRequired: true,
    };
}

function rejected(
    code: UploadWorksheetResult["error"],
    message: string,
): UploadOutcome<UploadWorksheetResult> {
    return {
        status: "rejected",
        result: { success: false, message, error: code, retryable: false },
    };
}

/** Returns the worksheet this request stored, a rejection, or null for a new request. */
export async function replayWorksheetUpload(
    tx: Prisma.TransactionClient,
    request: WorksheetUploadRequest,
): Promise<UploadOutcome<UploadWorksheetResult> | null> {
    const access = await authorizeWorksheetChange(
        tx,
        request.activityProgressId,
        request.actor,
    );
    return access.allowed
        ? replayForActivity(tx, request, access.activity)
        : rejected(access.code, access.message);
}

/** Returns the worksheet this request already stored, or stores it now. */
export async function saveWorksheetUpload(
    tx: Prisma.TransactionClient,
    request: WorksheetUploadRequest,
    file: WorksheetFile,
): Promise<UploadOutcome<UploadWorksheetResult>> {
    const { activityProgressId, idempotencyKey, actor } = request;
    const access = await authorizeWorksheetChange(tx, activityProgressId, actor);
    if (!access.allowed) return rejected(access.code, access.message);

    const { activity } = access;
    const replayed = await replayForActivity(tx, request, activity);
    if (replayed) return replayed;

    const existingUploads = await tx.worksheetUpload.findMany({
        where: { activityProgressId },
        select: { worksheetNumber: true },
    });
    const rejection = getWorksheetUploadRejection(activity, existingUploads.length);
    if (rejection) {
        return { status: "rejected", result: toUploadRejectionResult(rejection) };
    }

    const existingNumbers = new Set(
        existingUploads.map((upload) => upload.worksheetNumber),
    );
    let worksheetNumber = 1;
    while (existingNumbers.has(worksheetNumber)) worksheetNumber++;

    const upload = await tx.worksheetUpload.create({
        data: {
            activityProgressId,
            worksheetNumber,
            ...file,
            uploadedById: actor.id,
            idempotencyKey,
        },
        select: { id: true },
    });
    return finishStoredUpload(
        tx,
        activity,
        { id: upload.id, worksheetNumber, fileUrl: file.fileUrl },
        actor.id,
    );
}

/** Requires that the caller has already authorized the activity in this transaction. */
async function replayForActivity(
    tx: Prisma.TransactionClient,
    { idempotencyKey, actor }: WorksheetUploadRequest,
    activity: WorksheetActivity,
): Promise<UploadOutcome<UploadWorksheetResult> | null> {
    const upload = await tx.worksheetUpload.findUnique({
        where: { idempotencyKey },
        select: {
            id: true,
            activityProgressId: true,
            worksheetNumber: true,
            fileUrl: true,
            uploadedById: true,
        },
    });
    if (upload && upload.activityProgressId !== activity.id) {
        return rejected("UPLOAD_REQUEST_ID_INVALID", "คำขออัปโหลดไม่ถูกต้อง");
    }
    if (await isUploadRequestDeleted(tx, "worksheet", idempotencyKey, upload !== null)) {
        return DELETED_REQUEST_REJECTION;
    }
    if (!upload) return null;
    return finishStoredUpload(tx, activity, upload, upload.uploadedById ?? actor.id);
}

async function finishStoredUpload(
    tx: Prisma.TransactionClient,
    activity: WorksheetActivity,
    upload: { id: string; worksheetNumber: number; fileUrl: string },
    teacherId: string,
): Promise<UploadOutcome<UploadWorksheetResult>> {
    // The first uploader is credited with the activity.
    await tx.activityProgress.updateMany({
        where: { id: activity.id, teacherId: null },
        data: { teacherId },
    });
    const uploadedCount = await tx.worksheetUpload.count({
        where: { activityProgressId: activity.id },
    });
    const requiredCount = getRequiredWorksheetCount(activity.activityNumber);

    return {
        status: "stored",
        fileUrl: upload.fileUrl,
        result: {
            success: true,
            message: "อัปโหลดใบงานสำเร็จ",
            worksheet: {
                id: upload.id,
                worksheetNumber: upload.worksheetNumber,
                filePath: upload.fileUrl,
            },
            uploadedCount,
            requiredCount,
            allUploaded: uploadedCount >= requiredCount,
            activityNumber: activity.activityNumber,
        },
    };
}

/** Deletes the worksheet row and queues its file in the same transaction. */
export async function deleteWorksheetRecord(
    tx: Prisma.TransactionClient,
    uploadId: string,
    actor: WorksheetActor,
): Promise<{ deleted: true } | { deleted: false; message: string }> {
    const upload = await tx.worksheetUpload.findUnique({
        where: { id: uploadId },
        select: { activityProgressId: true, fileUrl: true, idempotencyKey: true },
    });
    if (!upload) return { deleted: false, message: "ไม่พบไฟล์ที่ต้องการลบ" };

    const { activityProgressId } = upload;
    const access = await authorizeWorksheetChange(tx, activityProgressId, actor);
    if (!access.allowed) return { deleted: false, message: access.message };

    await tx.worksheetUpload.delete({ where: { id: uploadId } });
    await recordUploadDeletion(tx, "worksheet", [upload]);
    const remainingCount = await tx.worksheetUpload.count({
        where: { activityProgressId },
    });
    if (remainingCount < getRequiredWorksheetCount(access.activity.activityNumber)) {
        await tx.activityProgress.updateMany({
            where: {
                id: activityProgressId,
                status: { in: ["completed", "pending_assessment"] },
            },
            data: { status: "in_progress", completedAt: null },
        });
    }
    return { deleted: true };
}
