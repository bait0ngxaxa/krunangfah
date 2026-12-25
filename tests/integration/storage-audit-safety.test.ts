import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import type { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { createStorageAuditDatabase, type StorageAuditDatabase } from "@/lib/services/storage-audit/database";
import { nodeAuditFileSystem, type AuditFileSystem } from "@/lib/services/storage-audit/file-system";
import { ids, pathOf, removeSandbox } from "./helpers/upload-fixture";
import {
    addJob, addPhoto, addWorksheet, audit, captureState, clearStorage, database, found, HOUR, newUrl, prepareStorage,
    putFile, retireVisit,
} from "./helpers/storage-audit-fixture";

beforeEach(prepareStorage);
afterEach(clearStorage);
afterAll(removeSandbox);

/** Runs a change after the audit has looked at a file for the first time. */
function afterFirstInspection(fileUrl: string, change: () => Promise<unknown>): AuditFileSystem {
    let changed = false;
    return {
        ...nodeAuditFileSystem,
        inspect: async (path) => {
            const entry = await nodeAuditFileSystem.inspect(path);
            if (!changed && path === pathOf(fileUrl)) {
                changed = true;
                await change();
            }
            return entry;
        },
    };
}

describe("changes during the audit", () => {
    it("does not report a file that becomes referenced", async () => {
        const fileUrl = await putFile(newUrl("worksheets"));
        const report = await audit({ fileSystem: afterFirstInspection(fileUrl, () => addWorksheet(fileUrl)) });
        expect(report.status).toBe("ok");
        expect(found(report)).toEqual({});
    });

    it("settles on the second look when the row appears after the first one", async () => {
        const fileUrl = await putFile(newUrl("worksheets"));
        let reads = 0;
        const reader: StorageAuditDatabase = {
            ...database,
            readOwnership: async (urls) => {
                const ownership = await database.readOwnership(urls);
                if (urls.includes(fileUrl) && ++reads === 1) await addWorksheet(fileUrl);
                return ownership;
            },
        };
        const report = await audit({ database: reader });
        expect(report.status).toBe("ok");
        expect(found(report)).toEqual({});
        expect(report.summary).toMatchObject({ transientObservations: 1, physicalFiles: 1 });
    });

    it("does not call a row missing when it is deleted together with its file", async () => {
        const { id, fileUrl } = await addWorksheet();
        await putFile(fileUrl);
        const reader: StorageAuditDatabase = {
            ...database,
            // The deletion and the cleanup both finish between the row and the file reads.
            readReferencePage: async (...args) => {
                const page = await database.readReferencePage(...args);
                if (page.some((row) => row.id === id)) {
                    await prisma.$transaction([
                        prisma.worksheetUpload.delete({ where: { id } }),
                        prisma.fileDeletionOutbox.create({ data: { fileUrl, processedAt: new Date() } }),
                    ]);
                    await rm(pathOf(fileUrl));
                }
                return page;
            },
        };
        const report = await audit({ database: reader });
        expect(report.status).toBe("ok");
        expect(found(report)).toEqual({});
    });

    it("drops a conflict that is resolved before it is confirmed", async () => {
        const { id, fileUrl } = await addWorksheet();
        await putFile(fileUrl);
        await addJob(fileUrl);
        let reads = 0;
        const reader: StorageAuditDatabase = {
            ...database,
            readOwnership: async (urls) => {
                const ownership = await database.readOwnership(urls);
                if (urls.includes(fileUrl) && ++reads === 1) await prisma.worksheetUpload.delete({ where: { id } });
                return ownership;
            },
        };
        const report = await audit({ database: reader });
        expect(report.status).toBe("ok");
        expect(found(report)).toEqual({ pendingDeletionFile: 1 });
        expect(report.summary.transientObservations).toBe(1);
    });

    it("tolerates files that disappear while the folder is listed", async () => {
        await putFile(newUrl("worksheets"), { ageMs: 0 });
        const report = await audit({
            fileSystem: {
                ...nodeAuditFileSystem,
                listNames: async function* (directory) {
                    yield* nodeAuditFileSystem.listNames(directory);
                    if (directory.endsWith("worksheets")) yield `${randomUUID()}.png`;
                },
            },
        });
        expect(report).toMatchObject({ status: "ok", complete: true });
        expect(report.summary).toMatchObject({ physicalFiles: 1, entriesInspected: 2, transientObservations: 1 });
    });
});

describe("read-only behaviour", () => {
    async function seedEveryState(): Promise<void> {
        await putFile((await addWorksheet()).fileUrl);
        await addWorksheet();
        const conflicted = await addWorksheet();
        await putFile(conflicted.fileUrl);
        await addJob(conflicted.fileUrl, { attempts: 9, lastError: "EACCES: denied", dueInMs: -30 * HOUR });
        await putFile((await addPhoto()).fileUrl);
        await retireVisit();
        await putFile(newUrl("worksheets"));
        await addJob(await putFile(newUrl("worksheets")));
        await addJob(await putFile(newUrl("home-visits")), { processed: true });
        await prisma.uploadDeletionTombstone.create({ data: { uploadType: "worksheet", requestId: randomUUID() } });
    }
    afterEach(() => prisma.uploadDeletionTombstone.deleteMany());

    it("changes no row, file, timestamp or folder and never runs due jobs", async () => {
        await seedEveryState();
        const before = await captureState();
        const report = await audit();
        expect(Object.keys(found(report)).length).toBeGreaterThan(5);
        expect(await captureState()).toEqual(before);
    });

    it("runs every query in a transaction where PostgreSQL refuses writes", async () => {
        await seedEveryState();
        const refusals: string[] = [];
        let transactions = 0;
        const probed = {
            $transaction: (query: (tx: PrismaClient) => Promise<unknown>, options: object) => {
                transactions += 1;
                return prisma.$transaction(async (tx) => {
                    const result = await query(tx as PrismaClient);
                    await tx.fileDeletionOutbox.deleteMany().catch((error: Error) => refusals.push(error.message));
                    return result;
                }, options);
            },
        } as unknown as PrismaClient;
        const before = await captureState();
        await audit({ database: createStorageAuditDatabase(probed) });
        expect(transactions).toBeGreaterThan(5);
        expect(refusals).toHaveLength(transactions);
        for (const message of refusals) expect(message).toMatch(/read-only transaction/);
        expect(await captureState()).toEqual(before);
    });
});

describe("bounded processing", () => {
    const ROWS = 1_203;

    it("covers several pages without a query per file", { timeout: 60_000 }, async () => {
        const urls = Array.from({ length: ROWS }, () => newUrl("worksheets"));
        await prisma.worksheetUpload.createMany({
            data: urls.map((fileUrl, index) => ({
                activityProgressId: ids.activity, worksheetNumber: 10_000 + index, fileUrl,
                fileName: "synthetic.png", fileType: "image/png", fileSize: 4,
            })),
        });
        // Rows 0-99 have no file. As many other files have no row.
        const orphans = Array.from({ length: 100 }, () => newUrl("worksheets"));
        for (const fileUrl of [...urls.slice(100), ...orphans]) await putFile(fileUrl);
        await prisma.fileDeletionOutbox.createMany({
            data: Array.from({ length: ROWS }, () => ({ fileUrl: newUrl("home-visits") })),
        });

        let queries = 0;
        let active = 0;
        let peak = 0;
        const counted = Object.fromEntries(Object.entries(database).map(([name, read]) => [
            name, (...args: never[]) => { queries += 1; return (read as (...input: never[]) => unknown)(...args); },
        ])) as unknown as StorageAuditDatabase;
        const report = await audit({
            database: counted, sampleLimit: 7,
            fileSystem: {
                ...nodeAuditFileSystem,
                inspect: async (path) => {
                    peak = Math.max(peak, ++active);
                    try { return await nodeAuditFileSystem.inspect(path); } finally { active -= 1; }
                },
            },
        });

        expect(report.summary).toMatchObject({ liveReferences: ROWS, physicalFiles: ROWS, logicalBytes: ROWS * 4 });
        expect(report.outbox?.unfinished).toBe(ROWS);
        expect(found(report)).toEqual({ missingLiveFile: 100, orphanCandidate: 100 });
        for (const kind of ["missingLiveFile", "orphanCandidate"] as const) {
            expect(report.findings[kind]).toMatchObject({ total: 100, omitted: 93 });
            expect(report.findings[kind].samples).toHaveLength(7);
        }
        const firstOrphans = orphans.map((url) => url.split("/").slice(-2).join("/")).sort().slice(0, 7);
        expect(report.findings.orphanCandidate.samples.map(({ file }) => file)).toEqual(firstOrphans);
        expect(report).toMatchObject({ truncated: true, findingsReturned: 14, findingsOmitted: 186 });
        expect(peak).toBeLessThanOrEqual(16);
        // Three pages each of rows, files and jobs, with at most one recheck per page.
        expect(queries).toBeLessThanOrEqual(25);
    });
});
