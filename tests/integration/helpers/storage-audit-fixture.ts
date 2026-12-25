import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { prisma } from "@/lib/database/prisma";
import { runStorageAudit } from "@/lib/services/storage-audit";
import { createStorageAuditDatabase, type StorageAuditDatabase } from "@/lib/services/storage-audit/database";
import { nodeAuditFileSystem, type AuditFileSystem } from "@/lib/services/storage-audit/file-system";
import type { FindingKind, StorageAuditOptions, StorageAuditReport } from "@/lib/services/storage-audit/types";
import { assertVerifiedIntegrationClient } from "../database-safety";
import { cleanUploadFixture, ids, pathOf, sandboxRoot, seedUploadFixture } from "./upload-fixture";

export const HOUR = 60 * 60 * 1_000;
export const uploadsRoot = join(sandboxRoot, ".data", "uploads");
export type Folder = "worksheets" | "home-visits";
export const database = createStorageAuditDatabase(prisma);

/** The audit reads whole tables, so rows left by other suites would change its totals. */
async function emptyUploadTables(): Promise<void> {
    assertVerifiedIntegrationClient(prisma);
    await prisma.fileDeletionOutbox.deleteMany();
    await prisma.homeVisitPhoto.deleteMany();
    await prisma.worksheetUpload.deleteMany();
}

/** PostgreSQL accepts slots 1 to 5, and every test starts with a new visit. */
let slot = 0;
export async function prepareStorage(): Promise<void> {
    slot = 0;
    await emptyUploadTables();
    await seedUploadFixture();
    await rm(join(sandboxRoot, ".data"), { recursive: true, force: true });
    for (const folder of ["worksheets", "home-visits"]) {
        await mkdir(join(uploadsRoot, folder), { recursive: true });
    }
}
export async function clearStorage(): Promise<void> {
    await emptyUploadTables();
    await cleanUploadFixture();
}

export const newUrl = (folder: Folder): string => `/api/uploads/${folder}/${randomUUID()}.png`;
export const sampleName = (fileUrl: string): string => fileUrl.split("/").slice(-2).join("/");

/** Writes four bytes by default, dated two days ago unless told otherwise. */
export async function putFile(fileUrl: string, { content = "seed", ageMs = 48 * HOUR } = {}): Promise<string> {
    await writeFile(pathOf(fileUrl), content);
    await touch(fileUrl, ageMs);
    return fileUrl;
}
export async function touch(fileUrl: string, ageMs: number): Promise<void> {
    const time = new Date(Date.now() - ageMs);
    await utimes(pathOf(fileUrl), time, time);
}

const metadata = { fileName: "นักเรียนตัวอย่าง.png", fileType: "image/png", fileSize: 4 };
let worksheetNumber = 0;
export async function addWorksheet(fileUrl = newUrl("worksheets")) {
    worksheetNumber += 1;
    return prisma.worksheetUpload.create({
        data: { ...metadata, activityProgressId: ids.activity, worksheetNumber, fileUrl },
    });
}
export async function addPhoto(fileUrl = newUrl("home-visits")) {
    slot += 1;
    return prisma.homeVisitPhoto.create({ data: { ...metadata, homeVisitId: ids.visit, slot, fileUrl } });
}
export const retireVisit = () =>
    prisma.homeVisit.update({ where: { id: ids.visit }, data: { deletedAt: new Date() } });

export async function addJob(fileUrl: string, data: {
    processed?: boolean; attempts?: number; dueInMs?: number; ageMs?: number; lastError?: string;
} = {}) {
    const now = Date.now();
    return prisma.fileDeletionOutbox.create({
        data: {
            fileUrl, attempts: data.attempts ?? 0, lastError: data.lastError ?? null,
            createdAt: new Date(now - (data.ageMs ?? 0)),
            nextAttemptAt: new Date(now + (data.dueInMs ?? -60_000)),
            processedAt: data.processed ? new Date(now) : null,
        },
    });
}

export function audit(overrides: Partial<StorageAuditOptions> & {
    database?: StorageAuditDatabase; fileSystem?: AuditFileSystem; now?: () => Date;
} = {}): Promise<StorageAuditReport> {
    const { database: reader = database, fileSystem = nodeAuditFileSystem, now, ...options } = overrides;
    return runStorageAudit({
        appRoot: sandboxRoot, database: reader, fileSystem, now,
        options: { graceHours: 24, overdueHours: 24, sampleLimit: 50, verbose: true, ...options },
    });
}

/** The totals of every kind that was found. */
export function found(report: StorageAuditReport): Partial<Record<FindingKind, number>> {
    return Object.fromEntries(
        Object.entries(report.findings).filter(([, { total }]) => total > 0).map(([kind, { total }]) => [kind, total]),
    );
}

/** Every audited row, and the name, content and timestamps of everything on disk. */
export async function captureState(): Promise<unknown> {
    const entries = (await readdir(join(sandboxRoot, ".data"), { recursive: true })).sort();
    const disk = await Promise.all(entries.map(async (name) => {
        const path = join(sandboxRoot, ".data", name);
        const { mode, size, mtimeMs, ctimeMs } = await stat(path);
        const isFile = (await stat(path)).isFile();
        return {
            name, mode, size, mtimeMs, ctimeMs,
            content: isFile ? createHash("sha256").update(await readFile(path)).digest("hex") : null,
        };
    }));
    const byId = { orderBy: { id: "asc" } } as const;
    return {
        disk,
        worksheets: await prisma.worksheetUpload.findMany(byId),
        photos: await prisma.homeVisitPhoto.findMany(byId),
        visits: await prisma.homeVisit.findMany(byId),
        jobs: await prisma.fileDeletionOutbox.findMany(byId),
        tombstones: await prisma.uploadDeletionTombstone.findMany({ orderBy: { requestId: "asc" } }),
    };
}
