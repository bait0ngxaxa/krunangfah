import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { runContenders } from "./helpers/contention";
import {
    breakCache, cleanUploadFixture, contentOf, expectedFiles, failAfterWrite, filesIn, ids, interceptTransactions,
    pathOf, photoFlow, pngContent, removeSandbox, sandboxRoot, seedFile, seedUploadFixture, users,
    worksheetFlow, type UploadFlow, type UploadReply,
} from "./helpers/upload-fixture";

const UNCONFIRMED = {
    success: false, error: "UPLOAD_UNCONFIRMED", retryable: true, message: ERROR_MESSAGES.upload.unconfirmed,
};
const CLEANUP_FAILED = "Failed to remove an unused upload file:";
const logged = () => vi.mocked(console.error).mock.calls.flat().join("\n");

beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await seedUploadFixture();
});
afterEach(async () => {
    vi.restoreAllMocks();
    await cleanUploadFixture();
});
afterAll(removeSandbox);

/** PostgreSQL commits the first transaction that stores a row; its reply never arrives. */
function loseAcknowledgement(flow: UploadFlow, afterCommit = async (): Promise<unknown> => undefined) {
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

describe.each([worksheetFlow, photoFlow])("$name upload", (flow) => {
    const seedRow = async (slot: number, key?: string) => {
        const fileUrl = await seedFile(flow.folder, `existing-${slot}`);
        const { id } = await flow.insert(prisma, slot, fileUrl, key);
        return { id, fileUrl };
    };

    describe("with an unknown commit outcome", () => {
        it("keeps the committed file and recovers the original record", async () => {
            const key = randomUUID();
            const fault = loseAcknowledgement(flow);
            const first = await flow.upload(key, pngContent("original"));
            fault.mockRestore();

            const [row, ...others] = await flow.rows();
            expect(others).toEqual([]);
            expect(first).toMatchObject({ success: true, id: row.id, fileUrl: row.fileUrl });
            expect(await contentOf(row.fileUrl)).toEqual(pngContent("original"));

            const retry = await flow.upload(key, pngContent("original"));
            expect(retry).toMatchObject({ success: true, id: row.id, fileUrl: row.fileUrl });
            expect(await flow.rows()).toEqual([row]);
            expect(await filesIn(flow.folder)).toEqual([basename(row.fileUrl)]);
            expect(await contentOf(row.fileUrl)).toEqual(pngContent("original"));
        });

        it("keeps the file when reconciliation also fails", async () => {
            const key = randomUUID();
            let offline = false;
            const fault = loseAcknowledgement(flow, async () => { offline = true; });
            const read = vi.spyOn(prisma[flow.model] as unknown as { findUnique: () => unknown }, "findUnique")
                .mockImplementation(() => {
                    expect(offline).toBe(true);
                    return Promise.reject(new Error("Synthetic database outage"));
                });
            const first = await flow.upload(key);
            expect(read).toHaveBeenCalledOnce();
            read.mockRestore();
            fault.mockRestore();

            const [row] = await flow.rows();
            expect(first).toMatchObject(UNCONFIRMED);
            expect(first.fileUrl).toBeUndefined();
            expect(await contentOf(row.fileUrl)).toEqual(pngContent(key));
            expect(logged()).toContain("Upload is unconfirmed");
            expect(await flow.upload(key)).toMatchObject({ success: true, id: row.id });
        });

        it("keeps the file while the original transaction is still committing", async () => {
            const key = randomUUID();
            const release = Promise.withResolvers<void>();
            const inserted = Promise.withResolvers<void>();
            let committed: Promise<unknown> = Promise.resolve();
            const fault = interceptTransactions(async (run, callback) => {
                if ((await filesIn(flow.folder)).length === 0) return run(callback);
                // The application sees an error while PostgreSQL has not committed yet.
                fault.mockRestore();
                committed = run(async (tx) => {
                    const result = await callback(tx);
                    inserted.resolve();
                    await release.promise;
                    return result;
                });
                await inserted.promise;
                throw new Error("Synthetic lost connection before commit");
            });
            try {
                expect(await flow.upload(key)).toMatchObject(UNCONFIRMED);
                expect(await flow.rows()).toEqual([]);
                expect(await filesIn(flow.folder)).toHaveLength(1);
            } finally {
                release.resolve();
                await committed;
            }
            const [row] = await flow.rows();
            expect(await contentOf(row.fileUrl)).toEqual(pngContent(key));
            expect(await flow.upload(key)).toMatchObject({ success: true, id: row.id, fileUrl: row.fileUrl });
            expect(await filesIn(flow.folder)).toEqual([basename(row.fileUrl)]);
        });

        it("keeps the file but hides it from a caller who has lost access", async () => {
            const fault = loseAcknowledgement(flow, () => prisma.teacher.update({
                where: { userId: users.classTeacher.id }, data: { advisoryClass: "ม.3/1" },
            }));
            const reply = await flow.upload(randomUUID());
            fault.mockRestore();
            const [row] = await flow.rows();
            expect(reply).toMatchObject({ success: false, error: "UPLOAD_ACCESS_DENIED" });
            expect(JSON.stringify(reply)).not.toContain(row.id);
            expect(JSON.stringify(reply)).not.toContain(basename(row.fileUrl));
            expect(await filesIn(flow.folder)).toEqual([basename(row.fileUrl)]);
        });
    });

    describe("after a confirmed rollback", () => {
        it("removes only its own file", async () => {
            const existing = await seedRow(1);
            const outside = join(sandboxRoot, ".data", "uploads", "unrelated.txt");
            await writeFile(outside, "unrelated");
            const fault = failAfterWrite(flow.model, "create");
            const reply = await flow.upload(randomUUID());
            fault.mockRestore();
            expect(reply).toMatchObject({ success: false, retryable: true });
            expect(reply.error).not.toBe("UPLOAD_UNCONFIRMED");
            expect((await flow.rows()).map(({ id }) => id)).toEqual([existing.id]);
            expect(await filesIn(flow.folder)).toEqual([basename(existing.fileUrl)]);
            expect((await contentOf(existing.fileUrl)).toString()).toBe("existing-1");
            expect(await readFile(outside, "utf8")).toBe("unrelated");
            await rm(outside);
        });

        it.each([
            ["already missing", false],
            ["impossible to delete", true],
        ])("keeps the original failure when the file is %s", async (_state, undeletable) => {
            const fault = failAfterWrite(flow.model, "create", async () => {
                const path = pathOf(`/${flow.folder}/${(await filesIn(flow.folder))[0]}`);
                await rm(path);
                // unlink cannot remove a directory.
                if (undeletable) await mkdir(path);
            });
            const reply = await flow.upload(randomUUID());
            fault.mockRestore();
            expect(reply).toMatchObject({ success: false, retryable: true });
            expect(await flow.rows()).toEqual([]);
            expect(logged().includes(CLEANUP_FAILED)).toBe(undeletable);
        });
    });

    it("creates no record when the file cannot be written", async () => {
        const blocker = pathOf(`/${flow.folder}/x`).slice(0, -2);
        await writeFile(blocker, "not a directory");
        try {
            expect(await flow.upload(randomUUID())).toMatchObject({ success: false, retryable: true });
            expect(await flow.rows()).toEqual([]);
        } finally {
            await rm(blocker);
        }
    });

    describe("under PostgreSQL contention", () => {
        const succeeded = (replies: UploadReply[]) => replies.filter(({ success }) => success);

        it("returns one record to two requests with the same ID", async () => {
            const key = randomUUID();
            const replies = await runContenders(flow.lockParent, () => flow.upload(key), () => flow.upload(key));
            const [row, ...others] = await flow.rows();
            expect(others).toEqual([]);
            for (const reply of replies) {
                expect(reply).toMatchObject({ success: true, id: row.id, fileUrl: row.fileUrl });
            }
            expect(await filesIn(flow.folder)).toEqual([basename(row.fileUrl)]);
            expect(await contentOf(row.fileUrl)).toEqual(pngContent(key));
        });

        it("gives different requests their own slots up to the limit", async () => {
            for (let slot = 1; slot <= flow.limit - 2; slot++) await seedRow(slot);
            const keys = [randomUUID(), randomUUID(), randomUUID()];
            const replies = await runContenders(flow.lockParent, ...keys.map((key) => () => flow.upload(key)));
            const rows = await flow.rows();
            expect(succeeded(replies)).toHaveLength(2);
            expect(replies.filter(({ error }) => error === "UPLOAD_LIMIT_REACHED")).toHaveLength(1);
            expect(rows.map(({ slot }) => slot)).toEqual(Array.from({ length: flow.limit }, (_, i) => i + 1));
            expect(await filesIn(flow.folder)).toEqual(await expectedFiles(flow));
            for (const { fileUrl, idempotencyKey } of rows.slice(flow.limit - 2)) {
                expect(await contentOf(fileUrl)).toEqual(pngContent(idempotencyKey ?? ""));
            }
        });

        it("keeps the winner's file when the same request already committed elsewhere", async () => {
            const key = randomUUID();
            const winnerUrl = await seedFile(flow.folder, "winner");
            let winnerId = "";
            const [reply] = await runContenders(async (tx) => {
                winnerId = (await flow.insert(tx, 1, winnerUrl, key)).id;
            }, () => flow.upload(key));
            expect(reply).toMatchObject({ success: true, id: winnerId, fileUrl: winnerUrl });
            expect(await flow.rows()).toHaveLength(1);
            expect(await filesIn(flow.folder)).toEqual([basename(winnerUrl)]);
            expect((await contentOf(winnerUrl)).toString()).toBe("winner");
        });
    });

    it("replays an upload that filled the last slot and rejects a new one", async () => {
        for (let slot = 1; slot < flow.limit; slot++) await seedRow(slot);
        const key = randomUUID();
        const first = await flow.upload(key);
        expect(first.success).toBe(true);
        expect(await flow.upload(key)).toMatchObject({ success: true, id: first.id, fileUrl: first.fileUrl });
        expect(await flow.upload(randomUUID())).toMatchObject({ success: false, error: "UPLOAD_LIMIT_REACHED" });
        expect(await filesIn(flow.folder)).toEqual(await expectedFiles(flow));
    });

    it("stays successful when cache invalidation fails after the commit", async () => {
        breakCache();

        const uploaded = await flow.upload(randomUUID());
        expect(uploaded.success).toBe(true);
        expect(await filesIn(flow.folder)).toEqual(await expectedFiles(flow));

        const [row] = await flow.rows();
        expect(await flow.remove(row.id)).toMatchObject({ success: true });
        expect(logged()).toContain("cache invalidation failed after commit");
        expect(await flow.rows()).toEqual([]);
        expect(await prisma.fileDeletionOutbox.findMany({
            where: { fileUrl: row.fileUrl }, select: { processedAt: true },
        })).toEqual([{ processedAt: null }]);
        expect(await filesIn(flow.folder)).toEqual([basename(row.fileUrl)]);
    });

    it("deletes a file once when two deletions overlap", async () => {
        const { id, fileUrl } = await seedRow(1);
        const replies = await runContenders(
            (tx) => flow.model === "worksheetUpload"
                ? tx.$queryRaw`SELECT id FROM worksheet_uploads WHERE id = ${id} FOR UPDATE`
                : tx.$queryRaw`SELECT id FROM home_visit_photos WHERE id = ${id} FOR UPDATE`,
            () => flow.remove(id), () => flow.remove(id),
        );
        expect(replies.filter(({ success }) => success)).toHaveLength(1);
        expect(await flow.rows()).toEqual([]);
        expect(await prisma.fileDeletionOutbox.count({ where: { fileUrl } })).toBe(1);
    });
});

it("credits the first uploader once when an unacknowledged worksheet is recovered", async () => {
    const fault = loseAcknowledgement(worksheetFlow);
    await worksheetFlow.upload(randomUUID());
    fault.mockRestore();
    const activity = await prisma.activityProgress.findUniqueOrThrow({ where: { id: ids.activity } });
    expect(activity).toMatchObject({ teacherId: users.classTeacher.id, status: "in_progress" });
});
