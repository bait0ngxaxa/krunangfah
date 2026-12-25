import { Prisma, type PrismaClient } from "@prisma/client";
import type { ManagedUploadCategory } from "@/lib/constants/uploads";
import type { UploadRecordType } from "./types";

const TRANSACTION_OPTIONS = {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    maxWait: 10_000,
    timeout: 30_000,
} as const;

/** The read methods that the audit may use. */
type ReadTransaction = {
    $queryRaw: Prisma.TransactionClient["$queryRaw"];
    worksheetUpload: Pick<Prisma.TransactionClient["worksheetUpload"], "findMany">;
    homeVisitPhoto: Pick<Prisma.TransactionClient["homeVisitPhoto"], "findMany">;
    fileDeletionOutbox: Pick<
        Prisma.TransactionClient["fileDeletionOutbox"],
        "findMany" | "count"
    >;
};

export interface UploadReference {
    recordType: UploadRecordType;
    id: string;
    fileUrl: string;
    fileSize: number;
    /** False for a photo whose home visit was soft-deleted. */
    live: boolean;
}

export interface Ownership {
    references: Map<string, UploadReference[]>;
    jobs: Map<string, { id: string; processed: boolean }>;
}

export interface UnfinishedJob {
    id: string;
    fileUrl: string;
    attempts: number;
    nextAttemptAt: Date;
    createdAt: Date;
    errorCategory: string | null;
}

export interface StorageAuditDatabase {
    readTime(): Promise<Date>;
    readReferencePage(
        category: ManagedUploadCategory,
        afterId: string | null,
        take: number,
    ): Promise<UploadReference[]>;
    /** Every row and job that names one of these URLs, read from one snapshot. */
    readOwnership(fileUrls: readonly string[]): Promise<Ownership>;
    countJobs(): Promise<{ total: number; processed: number }>;
    readUnfinishedJobPage(afterId: string | null, take: number): Promise<UnfinishedJob[]>;
}

const worksheetSelect = { id: true, fileUrl: true, fileSize: true } as const;
const photoSelect = {
    ...worksheetSelect,
    homeVisit: { select: { deletedAt: true } },
} as const;

type WorksheetRow = Prisma.WorksheetUploadGetPayload<{ select: typeof worksheetSelect }>;
type PhotoRow = Prisma.HomeVisitPhotoGetPayload<{ select: typeof photoSelect }>;

/** Disabled students and schools keep their files, so every worksheet row is live. */
function fromWorksheet(row: WorksheetRow): UploadReference {
    return { ...row, recordType: "worksheet", live: true };
}

function fromPhoto({ homeVisit, ...row }: PhotoRow): UploadReference {
    return { ...row, recordType: "home_visit_photo", live: homeVisit.deletedAt === null };
}

/** Reduces a stored error, which may hold an absolute path, to a known code. */
export function categorizeJobError(lastError: string | null): string | null {
    if (lastError === null) return null;
    if (lastError === "Unsupported file URL") return "UNSUPPORTED_URL";
    return /^(E[A-Z]{2,15}):/.exec(lastError)?.[1] ?? "OTHER";
}

function pageAfter(afterId: string | null, take: number) {
    return {
        where: afterId === null ? {} : { id: { gt: afterId } },
        orderBy: { id: "asc" },
        take,
    } as const;
}

async function readOwnership(
    tx: ReadTransaction,
    fileUrls: readonly string[],
): Promise<Ownership> {
    const where = { fileUrl: { in: [...fileUrls] } };
    const worksheets = await tx.worksheetUpload.findMany({ where, select: worksheetSelect });
    const photos = await tx.homeVisitPhoto.findMany({ where, select: photoSelect });
    const jobs = await tx.fileDeletionOutbox.findMany({
        where,
        select: { id: true, fileUrl: true, processedAt: true },
    });

    const references = new Map<string, UploadReference[]>();
    for (const row of [...worksheets.map(fromWorksheet), ...photos.map(fromPhoto)]) {
        references.set(row.fileUrl, [...(references.get(row.fileUrl) ?? []), row]);
    }
    return {
        references,
        jobs: new Map(
            jobs.map(({ id, fileUrl, processedAt }) => [
                fileUrl,
                { id, processed: processedAt !== null },
            ]),
        ),
    };
}

async function readUnfinishedJobPage(
    tx: ReadTransaction,
    afterId: string | null,
    take: number,
): Promise<UnfinishedJob[]> {
    const page = pageAfter(afterId, take);
    const rows = await tx.fileDeletionOutbox.findMany({
        ...page,
        where: { ...page.where, processedAt: null },
        select: {
            id: true,
            fileUrl: true,
            attempts: true,
            nextAttemptAt: true,
            createdAt: true,
            lastError: true,
        },
    });
    return rows.map(({ lastError, ...row }) => ({
        ...row,
        errorCategory: categorizeJobError(lastError),
    }));
}

/**
 * Each call is one short transaction that PostgreSQL itself keeps read-only, even
 * when the role may write. No row is locked, and none stays open during a disk scan.
 */
export function createStorageAuditDatabase(
    client: Pick<PrismaClient, "$transaction">,
): StorageAuditDatabase {
    const read = <T>(query: (tx: ReadTransaction) => Promise<T>): Promise<T> =>
        client.$transaction(async (tx) => {
            await tx.$executeRaw`SET TRANSACTION READ ONLY`;
            return query(tx);
        }, TRANSACTION_OPTIONS);

    return {
        readTime: () =>
            read(async (tx) => {
                const [row] = await tx.$queryRaw<{ now: Date }[]>`SELECT now() AS "now"`;
                if (!row) throw new Error("Database time is unavailable");
                return row.now;
            }),
        readReferencePage: (category, afterId, take) =>
            read(async (tx) => {
                const page = pageAfter(afterId, take);
                return category === "worksheets"
                    ? (
                          await tx.worksheetUpload.findMany({ ...page, select: worksheetSelect })
                      ).map(fromWorksheet)
                    : (await tx.homeVisitPhoto.findMany({ ...page, select: photoSelect })).map(
                          fromPhoto,
                      );
            }),
        readOwnership: (fileUrls) => read((tx) => readOwnership(tx, fileUrls)),
        countJobs: () =>
            read(async (tx) => ({
                total: await tx.fileDeletionOutbox.count(),
                processed: await tx.fileDeletionOutbox.count({
                    where: { processedAt: { not: null } },
                }),
            })),
        readUnfinishedJobPage: (afterId, take) =>
            read((tx) => readUnfinishedJobPage(tx, afterId, take)),
    };
}
