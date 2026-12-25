import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import {
    cleanUploadFixture, contentOf, expectedFiles, failAfterWrite, filesIn, ids, interceptTransactions,
    loseAcknowledgement, photoFlow, pngContent, removeSandbox, seedFile, seedUploadFixture, users, worksheetFlow,
} from "./helpers/upload-fixture";

// Redis is unavailable in this fixture, so PostgreSQL alone must hold these guarantees.
const DELETED = { success: false, error: "UPLOAD_REQUEST_DELETED", retryable: false, refreshRequired: true };

beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await seedUploadFixture();
});
afterEach(async () => {
    vi.restoreAllMocks();
    await cleanUploadFixture();
});
afterAll(removeSandbox);

const activity = () => prisma.activityProgress.findUniqueOrThrow({ where: { id: ids.activity } });
const tombstones = (requestId: string) => prisma.uploadDeletionTombstone.findMany({
    where: { requestId }, select: { uploadType: true },
});
const jobs = (fileUrl: string) => prisma.fileDeletionOutbox.count({ where: { fileUrl, processedAt: null } });

describe.each([worksheetFlow, photoFlow])("$name", (flow) => {
    async function store(key: string): Promise<{ id: string; fileUrl: string }> {
        const { id, fileUrl } = await flow.upload(key);
        if (!id || !fileUrl) throw new Error("Expected a stored upload");
        return { id, fileUrl };
    }

    it("rejects retries after a deletion but accepts the same file as a new request", async () => {
        const key = randomUUID();
        const content = pngContent("same picture");
        const first = await flow.upload(key, content);
        expect(await flow.upload(key, content)).toMatchObject({ success: true, id: first.id });
        const { fileUrl = "", id = "" } = first;
        expect(await flow.remove(id)).toMatchObject({ success: true });
        const before = await activity();

        const retries = await Promise.all([1, 2, 3].map(() => flow.upload(key, content)));
        for (const reply of retries) {
            expect(reply).toMatchObject(DELETED);
            expect(JSON.stringify(reply)).not.toContain(id);
            expect(JSON.stringify(reply)).not.toContain(basename(fileUrl));
        }
        expect(await flow.rows()).toEqual([]);
        expect(await activity()).toEqual(before);
        // Only the original file is left, waiting for the cleanup worker.
        expect(await filesIn(flow.folder)).toEqual([basename(fileUrl)]);
        expect(await jobs(fileUrl)).toBe(1);
        expect(await tombstones(key)).toEqual([{ uploadType: flow.uploadType }]);

        const fresh = await flow.upload(randomUUID(), content);
        expect(fresh.success).toBe(true);
        const [row, ...others] = await flow.rows();
        expect(others).toEqual([]);
        expect(row).toMatchObject({ id: fresh.id, slot: 1 });
        expect(await contentOf(row.fileUrl)).toEqual(content);
        expect(await flow.upload(key, content)).toMatchObject(DELETED);
        expect(await flow.rows()).toEqual([row]);
    });

    it("removes the file of a delayed retry that finds its request deleted", async () => {
        const key = randomUUID();
        const originalUrl = await seedFile(flow.folder, "original");
        let started = false;
        const fault = interceptTransactions(async (run, callback) => {
            // The retry has written its file. The original commits and is deleted first.
            if (!started && (await filesIn(flow.folder)).length > 1) {
                started = true;
                const { id } = await flow.insert(prisma, 1, originalUrl, key);
                expect(await flow.remove(id)).toMatchObject({ success: true });
            }
            return run(callback);
        });
        expect(await flow.upload(key)).toMatchObject(DELETED);
        expect(started).toBe(true);
        fault.mockRestore();
        expect(await flow.rows()).toEqual([]);
        expect(await filesIn(flow.folder)).toEqual([basename(originalUrl)]);
        expect((await contentOf(originalUrl)).toString()).toBe("original");
    });

    it("aborts a retry whose snapshot predates both the upload and its deletion", async () => {
        const key = randomUUID();
        let phase: "waiting" | "racing" | "done" = "waiting";
        const attempts: string[] = [];
        const fault = interceptTransactions(async (run, callback) => {
            if (phase === "racing") return run(callback);
            if (phase === "waiting" && (await filesIn(flow.folder)).length === 0) return run(callback);
            const isStale = phase === "waiting";
            try {
                const result = await run(async (tx) => {
                    if (isStale) {
                        // Take the snapshot, then let the original upload and its deletion commit.
                        await tx.$queryRaw`SELECT count(*) FROM schools`;
                        phase = "racing";
                        const { id } = await store(key);
                        expect(await flow.remove(id)).toMatchObject({ success: true });
                        phase = "done";
                    }
                    return callback(tx);
                });
                attempts.push("completed");
                return result;
            } catch (error) {
                attempts.push((error as { code?: string }).code ?? String(error));
                throw error;
            }
        });
        expect(await flow.upload(key)).toMatchObject(DELETED);
        fault.mockRestore();
        // PostgreSQL refuses the stale attempt, and the next one sees the deletion.
        expect(attempts).toEqual(["P2034", "completed"]);
        expect(await flow.rows()).toEqual([]);
        expect(await filesIn(flow.folder)).toHaveLength(1);
        expect(await tombstones(key)).toHaveLength(1);
    });

    it("lets an overlapping retry see the upload only until the deletion commits", async () => {
        const key = randomUUID();
        const original = await store(key);
        const release = Promise.withResolvers<void>();
        const written = Promise.withResolvers<void>();
        const fault = interceptTransactions((run, callback) => {
            fault.mockRestore();
            return run(async (tx) => {
                const result = await callback(tx);
                written.resolve();
                await release.promise;
                return result;
            });
        });
        const deletion = flow.remove(original.id);
        try {
            await written.promise;
            // The deletion has not committed, so this retry comes first.
            expect(await flow.upload(key)).toMatchObject({ success: true, ...original });
        } finally {
            release.resolve();
        }
        expect(await deletion).toMatchObject({ success: true });
        expect(await flow.upload(key)).toMatchObject(DELETED);
        expect(await flow.rows()).toEqual([]);
    });

    it.each([
        ["uploadDeletionTombstone", "createMany"], ["fileDeletionOutbox", "createMany"],
    ] as const)("keeps the upload and its request when the %s write fails", async (model, method) => {
        const key = randomUUID();
        const original = await store(key);
        await prisma.activityProgress.update({
            where: { id: ids.activity }, data: { status: "pending_assessment" },
        });
        const before = await activity();
        const fault = failAfterWrite(model, method);
        expect(await flow.remove(original.id)).toMatchObject({ success: false });
        fault.mockRestore();

        expect(await activity()).toEqual(before);
        expect(await tombstones(key)).toEqual([]);
        expect(await jobs(original.fileUrl)).toBe(0);
        expect(await contentOf(original.fileUrl)).toEqual(pngContent(key));
        expect(await flow.upload(key)).toMatchObject({ success: true, ...original });
    });

    it("reports a deletion that happened before an unacknowledged commit was reconciled", async () => {
        const key = randomUUID();
        let fileUrl = "";
        const fault = loseAcknowledgement(flow, async () => {
            const [row] = await flow.rows();
            fileUrl = row.fileUrl;
            expect(await flow.remove(row.id)).toMatchObject({ success: true });
        });
        expect(await flow.upload(key)).toMatchObject(DELETED);
        fault.mockRestore();
        expect(await flow.rows()).toEqual([]);
        // The file belongs to the cleanup worker, not to this request.
        expect(await filesIn(flow.folder)).toEqual([basename(fileUrl)]);
        expect(await jobs(fileUrl)).toBe(1);
    });

    it("deletes an upload that has no request ID without recording one", async () => {
        const count = await prisma.uploadDeletionTombstone.count();
        const fileUrl = await seedFile(flow.folder);
        const { id } = await flow.insert(prisma, 1, fileUrl);
        expect(await flow.remove(id)).toMatchObject({ success: true });
        expect(await flow.rows()).toEqual([]);
        expect(await jobs(fileUrl)).toBe(1);
        expect(await prisma.uploadDeletionTombstone.count()).toBe(count);
    });

    it("does not tell a caller without access that a request was deleted", async () => {
        const key = randomUUID();
        await flow.remove((await store(key)).id);
        await prisma.teacher.update({
            where: { userId: users.classTeacher.id }, data: { advisoryClass: "ม.3/1" },
        });
        expect(await flow.upload(key)).toMatchObject({ success: false, error: "UPLOAD_ACCESS_DENIED" });
    });

    it("changes nothing when a request is unexpectedly both stored and deleted", async () => {
        const key = randomUUID();
        const original = await store(key);
        await prisma.uploadDeletionTombstone.create({ data: { uploadType: flow.uploadType, requestId: key } });
        expect(await flow.upload(key)).toMatchObject(DELETED);
        expect(vi.mocked(console.error).mock.calls.flat().join()).toContain("both stored and deleted");
        expect((await flow.rows()).map(({ id }) => id)).toEqual([original.id]);
        expect(await filesIn(flow.folder)).toEqual(await expectedFiles(flow));
        expect(await flow.remove(original.id)).toMatchObject({ success: true });
        expect(await tombstones(key)).toHaveLength(1);
    });
});

it("keeps worksheet and photo request IDs separate", async () => {
    const key = randomUUID();
    const { id = "" } = await worksheetFlow.upload(key);
    await worksheetFlow.remove(id);
    expect(await photoFlow.upload(key)).toMatchObject({ success: true });
    expect(await worksheetFlow.upload(key)).toMatchObject(DELETED);
});
