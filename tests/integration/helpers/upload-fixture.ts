import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { Prisma, UploadType } from "@prisma/client";
import { vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { createMockUsers, mockSession } from "./auth-mock";
import { cleanupAll } from "./cleanup";
import {
    createTestAcademicYear,
    createTestActivityProgress,
    createTestPhqResult,
    createTestSchool,
    createTestStudent,
    createTestTeacher,
    createTestUser,
} from "./seed";

vi.mock("@/lib/cache/redis-lock", () => ({
    acquireRedisLock: async () => ({ status: "unavailable", reason: "client_unavailable" }),
    releaseRedisLock: async () => undefined,
}));
// Stored bytes equal the submitted bytes, so tests can compare file contents.
vi.mock("@/lib/utils/server-image-compression", () => ({
    compressWorksheetImageBuffer: async (buffer: Buffer) => ({
        buffer, extension: "png", mimeType: "image/png",
    }),
    isSupportedWorksheetImageExtension: () => true,
}));

/**
 * A temporary application root for this worker. Upload paths derive from
 * `process.cwd()`, so import action modules only after this module has loaded.
 */
export const sandboxRoot = mkdtempSync(join(tmpdir(), "krunangfah-uploads-"));
mkdirSync(join(sandboxRoot, ".data", "uploads"), { recursive: true });
const originalCwd = process.cwd;
process.cwd = () => sandboxRoot;

const directoryOf = (folder: string): string => join(sandboxRoot, ".data", "uploads", folder);
export const pathOf = (fileUrl: string): string =>
    join(sandboxRoot, ".data", "uploads", ...fileUrl.split("/").slice(-2));

export async function filesIn(folder: string): Promise<string[]> {
    return (await readdir(directoryOf(folder)).catch(() => [] as string[])).sort();
}

const trackedUrls = new Set<string>();

/** Creates a real managed file and returns its URL. */
export async function seedFile(folder: string, content = "seed"): Promise<string> {
    const name = `${randomUUID()}.png`;
    await mkdir(directoryOf(folder), { recursive: true });
    await writeFile(join(directoryOf(folder), name), content);
    const fileUrl = `/api/uploads/${folder}/${name}`;
    trackedUrls.add(fileUrl);
    return fileUrl;
}

export const users = createMockUsers("upload-integrity");
export const ADVISORY_CLASS = "ม.2/5";
export const ids = {
    school: "", otherSchool: "", student: "", term: "", nextTerm: "", phq: "", activity: "", visit: "",
};

export async function seedUploadFixture(): Promise<void> {
    ids.school = (await createTestSchool()).id;
    ids.otherSchool = (await createTestSchool()).id;
    await createTestUser(users.schoolAdmin, ids.school);
    await createTestUser(users.classTeacher, ids.school);
    await createTestUser(users.systemAdmin);
    await createTestTeacher(users.classTeacher.id, { advisoryClass: ADVISORY_CLASS });
    await createTestTeacher(users.schoolAdmin.id, { advisoryClass: "ม.3/1" });
    ids.term = (await createTestAcademicYear({ year: 2811 })).id;
    ids.nextTerm = (await createTestAcademicYear({ year: 2812 })).id;
    ids.student = (await createTestStudent(ids.school, { studentId: "UPLOAD-1", class: ADVISORY_CLASS })).id;
    ids.phq = (await createTestPhqResult(ids.student, ids.term, users.schoolAdmin.id)).id;
    ids.activity = (await createTestActivityProgress(ids.student, ids.phq, 1, { status: "in_progress" })).id;
    ids.visit = (await prisma.homeVisit.create({
        data: {
            studentId: ids.student, academicYearId: ids.term, visitNumber: 1,
            visitDate: new Date("2024-06-01"), description: "ข้อมูลทดสอบ",
            teacherName: "ครูทดสอบ", teacherRole: "ครูประจำชั้น", createdById: users.classTeacher.id,
        },
    })).id;
    mockSession(users.classTeacher);
}

export async function cleanUploadFixture(): Promise<void> {
    vi.mocked(revalidatePath).mockReset();
    vi.mocked(updateTag).mockReset();
    for (const folder of ["worksheets", "home-visits"]) {
        for (const name of await filesIn(folder)) trackedUrls.add(`/api/uploads/${folder}/${name}`);
        await rm(directoryOf(folder), { recursive: true, force: true });
    }
    await prisma.fileDeletionOutbox.deleteMany({ where: { fileUrl: { in: [...trackedUrls] } } });
    trackedUrls.clear();
    await prisma.systemAdminEvent.deleteMany({ where: { targetId: { in: [ids.activity, ids.phq] } } });
    await prisma.homeVisit.deleteMany({ where: { studentId: ids.student } });
    await cleanupAll();
}

export async function removeSandbox(): Promise<void> {
    process.cwd = originalCwd;
    await rm(sandboxRoot, { recursive: true, force: true });
}

const { revalidatePath, updateTag } = await import("next/cache");
/** Every cache invalidation throws until the fixture is cleaned. */
export function breakCache(): void {
    for (const invalidate of [revalidatePath, updateTag]) {
        vi.mocked(invalidate).mockImplementation(() => { throw new Error("Synthetic cache outage"); });
    }
}

const { uploadWorksheet, deleteWorksheetUpload } = await import("@/lib/actions/activity/file-utils");
const { uploadHomeVisitPhoto, deleteHomeVisitPhoto } = await import("@/lib/actions/home-visit-photo.actions");

export interface StoredFile { id: string; fileUrl: string; idempotencyKey: string | null; slot: number }
export interface UploadReply {
    success: boolean; message: string; error?: string; retryable?: boolean; refreshRequired?: boolean;
    id?: string; fileUrl?: string;
}
export interface UploadFlow {
    name: string;
    folder: "worksheets" | "home-visits";
    model: "worksheetUpload" | "homeVisitPhoto";
    uploadType: UploadType;
    /** Files that one activity or visit accepts. */
    limit: number;
    upload: (key: string, content?: Buffer) => Promise<UploadReply>;
    remove: (id: string) => Promise<{ success: boolean; message: string }>;
    rows: () => Promise<StoredFile[]>;
    /** Inserts a committed row through any client. */
    insert: (client: Prisma.TransactionClient, slot: number, fileUrl: string, key?: string) => Promise<{ id: string }>;
    /** Blocks an insert that refers to this activity or visit. */
    lockParent: (tx: Prisma.TransactionClient) => Promise<unknown>;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const pngContent = (text: string): Buffer => Buffer.concat([PNG_SIGNATURE, Buffer.from(text)]);

function createForm(key: string, content: Buffer): FormData {
    const form = new FormData();
    form.set("file", new File([new Uint8Array(content)], "synthetic.png", { type: "image/png" }));
    form.set("uploadRequestId", key);
    return form;
}

export async function uploadWorksheetTo(
    activityId: string, key: string, content = pngContent(key),
): Promise<UploadReply> {
    const { worksheet, ...reply } = await uploadWorksheet(activityId, createForm(key, content));
    return { ...reply, id: worksheet?.id, fileUrl: worksheet?.filePath };
}

export const worksheetFlow: UploadFlow = {
    name: "worksheet", folder: "worksheets", model: "worksheetUpload", uploadType: "worksheet", limit: 2,
    upload: (key, content) => uploadWorksheetTo(ids.activity, key, content),
    remove: deleteWorksheetUpload,
    rows: async () => (await prisma.worksheetUpload.findMany({
        where: { activityProgressId: ids.activity }, orderBy: { worksheetNumber: "asc" },
        select: { id: true, fileUrl: true, idempotencyKey: true, worksheetNumber: true },
    })).map(({ worksheetNumber, ...row }) => ({ ...row, slot: worksheetNumber })),
    insert: (client, slot, fileUrl, key) => client.worksheetUpload.create({
        data: {
            activityProgressId: ids.activity, worksheetNumber: slot, fileUrl, idempotencyKey: key,
            fileName: "synthetic.png", fileType: "image/png", fileSize: 1, uploadedById: users.schoolAdmin.id,
        },
    }),
    lockParent: (tx) => tx.$queryRaw`SELECT id FROM activity_progress WHERE id = ${ids.activity} FOR UPDATE`,
};

export const photoFlow: UploadFlow = {
    name: "home visit photo", folder: "home-visits", model: "homeVisitPhoto", uploadType: "home_visit_photo", limit: 5,
    upload: async (key, content = pngContent(key)) => {
        const { photo, ...reply } = await uploadHomeVisitPhoto(ids.visit, createForm(key, content));
        return { ...reply, id: photo?.id, fileUrl: photo?.fileUrl };
    },
    remove: deleteHomeVisitPhoto,
    rows: () => prisma.homeVisitPhoto.findMany({
        where: { homeVisitId: ids.visit }, orderBy: { slot: "asc" },
        select: { id: true, fileUrl: true, idempotencyKey: true, slot: true },
    }),
    insert: (client, slot, fileUrl, key) => client.homeVisitPhoto.create({
        data: {
            homeVisitId: ids.visit, slot, fileUrl, idempotencyKey: key,
            fileName: "synthetic.png", fileType: "image/png", fileSize: 1,
        },
    }),
    lockParent: (tx) => tx.$queryRaw`SELECT id FROM home_visits WHERE id = ${ids.visit} FOR UPDATE`,
};

/** Every stored row must have its own file, and no other file may remain. */
export async function expectedFiles(flow: UploadFlow): Promise<string[]> {
    return (await flow.rows()).map(({ fileUrl }) => basename(fileUrl)).sort();
}
export const contentOf = (fileUrl: string): Promise<Buffer> => readFile(pathOf(fileUrl));

type Callback = (tx: Prisma.TransactionClient) => Promise<unknown>;

/** Replaces `prisma.$transaction` with a wrapper that receives the real one. */
export function interceptTransactions(
    wrapper: (run: (callback: Callback) => Promise<unknown>, callback: Callback) => Promise<unknown>,
) {
    const transaction = prisma.$transaction.bind(prisma);
    return vi.spyOn(prisma, "$transaction").mockImplementation(((callback: Callback, options: object) =>
        wrapper((real) => transaction(real, options), callback)) as never);
}

/** PostgreSQL commits the first transaction that stores a row; its reply never arrives. */
export function loseAcknowledgement(flow: UploadFlow, afterCommit = async (): Promise<unknown> => undefined) {
    let lost = false;
    return interceptTransactions(async (run, callback) => {
        const before = lost ? 0 : (await flow.rows()).length;
        const result = await run(callback);
        if (!lost && (await flow.rows()).length > before) {
            lost = true;
            await afterCommit();
            throw new Error("Synthetic lost commit acknowledgement");
        }
        return result;
    });
}

/** Fails one real write inside its transaction, after PostgreSQL has performed it. */
export function failAfterWrite(
    model: "worksheetUpload" | "homeVisitPhoto" | "fileDeletionOutbox" | "uploadDeletionTombstone" | "systemAdminEvent",
    method: "create" | "createMany",
    before: () => Promise<unknown> = async () => undefined,
) {
    return interceptTransactions((run, callback) => run(async (tx) => {
        const delegate = tx[model] as unknown as Record<string, (input: unknown) => Promise<unknown>>;
        const write = delegate[method].bind(delegate);
        const spy = vi.spyOn(delegate, method).mockImplementation(async (input) => {
            await write(input);
            await before();
            throw new Error("Synthetic failure inside the transaction");
        });
        try {
            return await callback(tx);
        } finally {
            spy.mockRestore();
        }
    }));
}
