import type { Prisma, UploadType } from "@prisma/client";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { logError } from "@/lib/utils/logging";

/** Terminal: retrying the same request can never succeed. Names no file or person. */
export const DELETED_REQUEST_REJECTION = {
    status: "rejected",
    result: {
        success: false,
        message: ERROR_MESSAGES.upload.requestDeleted,
        error: "UPLOAD_REQUEST_DELETED",
        retryable: false,
        refreshRequired: true,
    },
} as const;

interface DeletedUpload {
    fileUrl: string;
    /** Null for uploads stored before request IDs existed. */
    idempotencyKey: string | null;
}

/**
 * Remembers the request IDs of deleted uploads and queues their files. Call it in
 * the transaction that deletes the rows. The row held the only record of its
 * request ID, so without this a late retry would store the file again.
 */
export async function recordUploadDeletion(
    tx: Prisma.TransactionClient,
    uploadType: UploadType,
    uploads: readonly DeletedUpload[],
): Promise<void> {
    const tombstones = uploads.flatMap(({ idempotencyKey }) =>
        idempotencyKey === null ? [] : [{ uploadType, requestId: idempotencyKey }],
    );
    if (tombstones.length > 0) {
        // The only unique key is the identity itself, so a skipped duplicate
        // means that this request is already blocked.
        await tx.uploadDeletionTombstone.createMany({
            data: tombstones,
            skipDuplicates: true,
        });
    }
    await tx.fileDeletionOutbox.createMany({
        data: uploads.map(({ fileUrl }) => ({ fileUrl })),
        skipDuplicates: true,
    });
}

/**
 * Tells whether this request's upload was deleted. The answer is authoritative
 * only inside the Serializable transaction that also stores the upload: if a
 * deletion commits in between, PostgreSQL aborts that transaction.
 */
export async function isUploadRequestDeleted(
    tx: Prisma.TransactionClient,
    uploadType: UploadType,
    requestId: string,
    isStored: boolean,
): Promise<boolean> {
    const tombstone = await tx.uploadDeletionTombstone.findUnique({
        where: { uploadType_requestId: { uploadType, requestId } },
        select: { requestId: true },
    });
    if (tombstone && isStored) {
        // Should be impossible. The stored row and its file are left untouched.
        logError("Upload request is both stored and deleted:", { uploadType, requestId });
    }
    return tombstone !== null;
}
