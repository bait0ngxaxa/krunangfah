import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { revalidateAnalyticsCache } from "@/lib/actions/analytics/cache";
import { revalidateCommitted } from "@/lib/actions/post-commit-revalidation";
import { revalidateStudentsCache } from "@/lib/actions/student/cache";

/**
 * Deletes the matching worksheet rows and queues their files in the caller's
 * transaction. The cleanup worker removes the files after the commit.
 */
export async function deleteWorksheetsAndQueueFiles(
    tx: Prisma.TransactionClient,
    where: Prisma.WorksheetUploadWhereInput,
): Promise<void> {
    const files = await tx.worksheetUpload.findMany({
        where,
        select: { fileUrl: true },
    });
    if (files.length === 0) return;

    await tx.worksheetUpload.deleteMany({ where });
    await tx.fileDeletionOutbox.createMany({
        data: files.map(({ fileUrl }) => ({ fileUrl })),
        skipDuplicates: true,
    });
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
