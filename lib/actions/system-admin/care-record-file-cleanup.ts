import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { revalidateAnalyticsCache } from "@/lib/actions/analytics/cache";
import { revalidateCommitted } from "@/lib/actions/post-commit-revalidation";
import { revalidateStudentsCache } from "@/lib/actions/student/cache";
import { recordUploadDeletion } from "@/lib/services/upload-deletion";

/**
 * Deletes the matching worksheet rows, blocks their request IDs and queues their
 * files in the caller's Serializable transaction, whose snapshot makes the read
 * and the delete cover the same rows. The cleanup worker removes the files later.
 */
export async function deleteWorksheetsAndQueueFiles(
    tx: Prisma.TransactionClient,
    where: Prisma.WorksheetUploadWhereInput,
): Promise<void> {
    const uploads = await tx.worksheetUpload.findMany({
        where,
        select: { fileUrl: true, idempotencyKey: true },
    });
    if (uploads.length === 0) return;

    await tx.worksheetUpload.deleteMany({ where });
    await recordUploadDeletion(tx, "worksheet", uploads);
}

/** Refreshes pages after a reset has committed. */
export async function revalidateCommittedReset(
    schoolId: string,
    studentId: string,
): Promise<void> {
    await revalidateCommitted("Care record reset", [
        () => revalidateStudentsCache(schoolId, studentId),
        () => revalidatePath(`/students/${studentId}`),
        () => revalidatePath("/admin/system"),
        () => revalidateAnalyticsCache(schoolId),
    ]);
}
