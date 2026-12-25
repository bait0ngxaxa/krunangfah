import type { Prisma } from "@prisma/client";
import {
    canMutateAcademicYearContext,
    LATEST_CARE_RECORD_ONLY_MESSAGE,
} from "@/lib/actions/care-record-current-policy";
import type { HomeVisitPhotoUploadResult } from "@/lib/actions/home-visit-photo.actions";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { verifyStudentAccessForUser } from "@/lib/security/student-access";
import type { UploadOutcome } from "@/lib/services/upload-candidate";
import {
    DELETED_REQUEST_REJECTION,
    isUploadRequestDeleted,
    recordUploadDeletion,
} from "@/lib/services/upload-deletion";

/** Maximum photos per home visit */
export const MAX_PHOTOS_PER_VISIT = 5;

const ACCESS_DENIED_MESSAGE = "ไม่มีสิทธิ์เข้าถึงข้อมูลนี้";

export interface HomeVisitPhotoRequest {
    homeVisitId: string;
    idempotencyKey: string;
    actorId: string;
}

export interface HomeVisitPhotoFile {
    fileName: string;
    fileUrl: string;
    fileType: string;
    fileSize: number;
}

type HomeVisitAccess =
    | { allowed: true; studentId: string }
    | {
          allowed: false;
          code: "UPLOAD_NOT_FOUND" | "UPLOAD_ACCESS_DENIED";
          message: string;
      };

/**
 * Decides from stored state whether the actor may change this visit's photos.
 * The stored role is used because the session may predate a role change.
 * Callers repeat it inside every transaction attempt.
 */
export async function authorizeHomeVisitPhotoChange(
    client: Pick<
        Prisma.TransactionClient,
        "homeVisit" | "phqResult" | "student" | "user"
    >,
    homeVisitId: string,
    actorId: string,
): Promise<HomeVisitAccess> {
    const homeVisit = await client.homeVisit.findFirst({
        where: { id: homeVisitId, deletedAt: null },
        select: { studentId: true, academicYearId: true },
    });
    if (!homeVisit) {
        return {
            allowed: false,
            code: "UPLOAD_NOT_FOUND",
            message: "ไม่พบข้อมูลการเยี่ยมบ้าน",
        };
    }

    const deny = (message: string): HomeVisitAccess => ({
        allowed: false,
        code: "UPLOAD_ACCESS_DENIED",
        message,
    });
    const actor = await client.user.findUnique({
        where: { id: actorId },
        select: { role: true, deletedAt: true },
    });
    if (!actor || actor.deletedAt) return deny(ACCESS_DENIED_MESSAGE);
    if (actor.role === "system_admin") {
        return deny(ERROR_MESSAGES.role.systemAdminReadonly("แก้ไขข้อมูล"));
    }

    const access = await verifyStudentAccessForUser(
        {
            studentId: homeVisit.studentId,
            userId: actorId,
            userRole: actor.role,
            mode: "manage",
        },
        client,
    );
    if (!access.allowed) return deny(access.error || ACCESS_DENIED_MESSAGE);

    const isCurrentContext = await canMutateAcademicYearContext(
        homeVisit.studentId,
        homeVisit.academicYearId,
        client,
    );
    return isCurrentContext
        ? { allowed: true, studentId: homeVisit.studentId }
        : deny(LATEST_CARE_RECORD_ONLY_MESSAGE);
}

type PhotoOutcome = UploadOutcome<HomeVisitPhotoUploadResult>;

function rejected(
    code: HomeVisitPhotoUploadResult["error"],
    message: string,
): PhotoOutcome {
    return { status: "rejected", result: { success: false, message, error: code } };
}

function stored(photo: { id: string; fileUrl: string; fileName: string }): PhotoOutcome {
    const { id, fileUrl, fileName } = photo;
    return {
        status: "stored",
        fileUrl,
        result: {
            success: true,
            message: "อัปโหลดรูปภาพสำเร็จ",
            photo: { id, fileUrl, fileName },
        },
    };
}

/** Returns the photo this request stored, a rejection, or null for a new request. */
export async function replayHomeVisitPhoto(
    tx: Prisma.TransactionClient,
    { homeVisitId, idempotencyKey, actorId }: HomeVisitPhotoRequest,
): Promise<PhotoOutcome | null> {
    const access = await authorizeHomeVisitPhotoChange(tx, homeVisitId, actorId);
    if (!access.allowed) return rejected(access.code, access.message);

    const photo = await tx.homeVisitPhoto.findUnique({
        where: { idempotencyKey },
        select: { id: true, homeVisitId: true, fileName: true, fileUrl: true },
    });
    if (photo && photo.homeVisitId !== homeVisitId) {
        return rejected("UPLOAD_REQUEST_ID_INVALID", "คำขออัปโหลดไม่ถูกต้อง");
    }
    if (await isUploadRequestDeleted(tx, "home_visit_photo", idempotencyKey, photo !== null)) {
        return DELETED_REQUEST_REJECTION;
    }
    return photo && stored(photo);
}

/** Returns the photo this request already stored, or stores it now. */
export async function saveHomeVisitPhoto(
    tx: Prisma.TransactionClient,
    request: HomeVisitPhotoRequest,
    file: HomeVisitPhotoFile,
): Promise<PhotoOutcome> {
    const replayed = await replayHomeVisitPhoto(tx, request);
    if (replayed) return replayed;

    const { homeVisitId, idempotencyKey } = request;
    const slot = await findAvailableSlot(tx, homeVisitId);
    if (slot === null) {
        return rejected(
            "UPLOAD_LIMIT_REACHED",
            `อัปโหลดรูปภาพได้สูงสุด ${MAX_PHOTOS_PER_VISIT} รูปต่อครั้ง`,
        );
    }
    return stored(
        await tx.homeVisitPhoto.create({
            data: { homeVisitId, slot, ...file, idempotencyKey },
            select: { id: true, fileUrl: true, fileName: true },
        }),
    );
}

async function findAvailableSlot(
    tx: Prisma.TransactionClient,
    homeVisitId: string,
): Promise<number | null> {
    const photos = await tx.homeVisitPhoto.findMany({
        where: { homeVisitId },
        select: { slot: true },
    });
    const occupiedSlots = new Set(photos.map((photo) => photo.slot));
    for (let slot = 1; slot <= MAX_PHOTOS_PER_VISIT; slot++) {
        if (!occupiedSlots.has(slot)) return slot;
    }
    return null;
}

/** Deletes the photo row and queues its file in the same transaction. */
export async function deleteHomeVisitPhotoRecord(
    tx: Prisma.TransactionClient,
    photoId: string,
    actorId: string,
): Promise<{ deleted: true; studentId: string } | { deleted: false; message: string }> {
    const photo = await tx.homeVisitPhoto.findUnique({
        where: { id: photoId },
        select: { homeVisitId: true, fileUrl: true, idempotencyKey: true },
    });
    if (!photo) return { deleted: false, message: "ไม่พบรูปภาพที่ต้องการลบ" };

    const access = await authorizeHomeVisitPhotoChange(tx, photo.homeVisitId, actorId);
    if (!access.allowed) return { deleted: false, message: access.message };

    await tx.homeVisitPhoto.delete({ where: { id: photoId } });
    await recordUploadDeletion(tx, "home_visit_photo", [photo]);
    return { deleted: true, studentId: access.studentId };
}
