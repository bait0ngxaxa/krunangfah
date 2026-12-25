import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { createTestActivityProgress, createTestPhqResult, createTestStudent } from "./helpers/seed";
import {
    breakCache, cleanUploadFixture, failAfterWrite, ids, pathOf, removeSandbox, seedFile, seedUploadFixture,
    uploadWorksheetTo, users,
} from "./helpers/upload-fixture";

const { resetSystemActivityProgress } = await import("@/lib/actions/system-admin/care-records-activity-reset");
const { resetSystemPhqResult } = await import("@/lib/actions/system-admin/care-records-phq-reset");
const { processFileDeletionOutbox } = await import("@/lib/services/file-deletion-outbox");

const actor = { id: users.systemAdmin.id, name: "ผู้ดูแล", email: "admin@test.local", role: "system_admin" as const };
let activities: { id: string; fileUrl: string; key: string | null }[];
let unrelatedUrl: string;

async function seedActivity(studentId: string, phqResultId: string, activityNumber: number, key: string | null = null) {
    const { id } = await prisma.activityProgress.upsert({
        where: { studentId_phqResultId_activityNumber: { studentId, phqResultId, activityNumber } },
        create: { studentId, phqResultId, activityNumber, status: "completed" },
        update: { status: "completed" },
    });
    const fileUrl = await seedFile("worksheets");
    await prisma.worksheetUpload.create({
        data: {
            activityProgressId: id, worksheetNumber: 1, fileUrl, idempotencyKey: key,
            fileName: "synthetic.png", fileType: "image/png", fileSize: 4,
        },
    });
    return { id, fileUrl, key };
}

const allUrls = () => [...activities.map(({ fileUrl }) => fileUrl), unrelatedUrl];
const jobs = async () => (await prisma.fileDeletionOutbox.findMany({
    where: { fileUrl: { in: allUrls() } }, select: { fileUrl: true },
})).map(({ fileUrl }) => fileUrl).sort();
const deletedRequests = async () => (await prisma.uploadDeletionTombstone.findMany({
    where: { requestId: { in: activities.flatMap(({ key }) => key ?? []) } },
})).map(({ uploadType, requestId }) => `${uploadType}:${requestId}`).sort();
const storedUrls = async () => (await prisma.worksheetUpload.findMany({
    where: { fileUrl: { in: allUrls() } }, select: { fileUrl: true },
})).map(({ fileUrl }) => fileUrl).sort();
const existing = () => allUrls().filter((url) => existsSync(pathOf(url))).sort();
const state = () => Promise.all([
    prisma.activityProgress.findMany({ where: { studentId: ids.student }, orderBy: { activityNumber: "asc" } }),
    prisma.phqResult.findMany({ where: { studentId: ids.student } }),
    storedUrls(),
    jobs(),
    deletedRequests(),
    prisma.systemAdminEvent.count({ where: { targetId: { in: [ids.activity, ids.phq, activities[1].id] } } }),
]);

async function resetActivity(index: number) {
    const { id, updatedAt } = await prisma.activityProgress.findUniqueOrThrow({ where: { id: activities[index].id } });
    return resetSystemActivityProgress({ id, expectedUpdatedAt: updatedAt, reason: "ทดสอบล้างผล" }, actor);
}
async function resetPhq(id = ids.phq) {
    const { updatedAt } = await prisma.phqResult.findUniqueOrThrow({ where: { id } });
    return resetSystemPhqResult({ id, expectedUpdatedAt: updatedAt, reason: "ทดสอบล้างผล" }, actor);
}
/**
 * Prisma stamps `nextAttemptAt` from its own engine clock, which can run a few
 * milliseconds ahead of the `Date` the worker compares it with. A new job may
 * therefore not be due yet, so tests that need a due job must say so.
 */
async function makeJobsDue(): Promise<void> {
    await prisma.fileDeletionOutbox.updateMany({
        where: { fileUrl: { in: allUrls() }, processedAt: null },
        data: { nextAttemptAt: new Date(Date.now() - 60_000) },
    });
}
async function drainOutbox(): Promise<void> {
    while (true) {
        const { processed, failed } = await processFileDeletionOutbox(100);
        if (processed + failed === 0) return;
    }
}

beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await seedUploadFixture();
    activities = [];
    // The third upload predates request IDs.
    for (const [index, key] of [randomUUID(), randomUUID(), null].entries()) {
        activities.push(await seedActivity(ids.student, ids.phq, index + 1, key));
    }
    const other = await createTestStudent(ids.school, { studentId: "UPLOAD-2" });
    const otherPhq = await createTestPhqResult(other.id, ids.term, users.schoolAdmin.id);
    unrelatedUrl = (await seedActivity(other.id, otherPhq.id, 1)).fileUrl;
});
afterEach(async () => {
    vi.restoreAllMocks();
    await prisma.systemAdminEvent.deleteMany({ where: { targetId: { in: activities.map(({ id }) => id) } } });
    await cleanUploadFixture();
});
afterAll(removeSandbox);

it("queues the files of a reset activity and every later one", async () => {
    const [first, ...affected] = activities;
    const urls = affected.map(({ fileUrl }) => fileUrl).sort();
    expect(await resetActivity(1)).toMatchObject({
        success: true, message: "ล้างผลกิจกรรมและถอยกลับเป็นกำลังดำเนินการแล้ว",
    });
    expect(await jobs()).toEqual(urls);
    expect(await storedUrls()).toEqual([first.fileUrl, unrelatedUrl].sort());
    // Nothing is deleted until the worker runs, even if this process stops now.
    expect(existing()).toEqual(allUrls().sort());
    const [rows] = await state();
    expect(rows.map(({ status }) => status)).toEqual(["completed", "in_progress", "locked"]);
    expect(await prisma.systemAdminEvent.count({
        where: { targetId: activities[1].id, action: "RESET" },
    })).toBe(1);

    await makeJobsDue();
    await drainOutbox();
    expect(existing()).toEqual([first.fileUrl, unrelatedUrl].sort());
    expect(await prisma.fileDeletionOutbox.count({
        where: { fileUrl: { in: urls }, processedAt: { not: null } },
    })).toBe(2);
});

it("queues every worksheet of a reset PHQ result", async () => {
    expect(await resetPhq()).toMatchObject({ success: true, message: "ล้างผล PHQ เพื่อให้ครูทำใหม่แล้ว" });
    expect(await jobs()).toEqual(activities.map(({ fileUrl }) => fileUrl).sort());
    expect(await storedUrls()).toEqual([unrelatedUrl]);
    expect(existing()).toEqual(allUrls().sort());
    await makeJobsDue();
    await drainOutbox();
    expect(existing()).toEqual([unrelatedUrl]);
});

it("keeps an earlier screening when a PHQ result without worksheets is reset", async () => {
    const latest = await createTestPhqResult(ids.student, ids.nextTerm, users.schoolAdmin.id);
    expect((await resetPhq(latest.id)).success).toBe(true);
    await prisma.systemAdminEvent.deleteMany({ where: { targetId: latest.id } });
    expect(await jobs()).toEqual([]);
    expect(await storedUrls()).toEqual(allUrls().sort());
    expect(await prisma.phqResult.findMany({ where: { studentId: ids.student }, select: { id: true } }))
        .toEqual([{ id: ids.phq }]);
});

it("reuses a job that already exists for the same file", async () => {
    await prisma.fileDeletionOutbox.create({ data: { fileUrl: activities[2].fileUrl } });
    expect((await resetActivity(1)).success).toBe(true);
    expect(await jobs()).toEqual([activities[1].fileUrl, activities[2].fileUrl].sort());
});

it("does not restore reset worksheets when their uploads are retried", async () => {
    const [first, second] = activities;
    expect((await resetActivity(0)).success).toBe(true);
    expect(await deletedRequests()).toEqual([`worksheet:${first.key}`, `worksheet:${second.key}`].sort());
    const before = await state();
    for (const { id, key } of [first, second]) {
        expect(await uploadWorksheetTo(id, key ?? "")).toMatchObject({
            success: false, error: "UPLOAD_REQUEST_DELETED", retryable: false, refreshRequired: true,
        });
    }
    expect(await state()).toEqual(before);
    expect(before[0].map(({ status, teacherId }) => [status, teacherId]))
        .toEqual([["in_progress", null], ["locked", null], ["locked", null]]);

    expect(await uploadWorksheetTo(first.id, randomUUID())).toMatchObject({ success: true });
    expect(await uploadWorksheetTo(second.id, randomUUID())).toMatchObject({ error: "UPLOAD_ACTIVITY_LOCKED" });
});

it("does not restore worksheets of a reset PHQ result, even in a new screening", async () => {
    const [{ id, key }, second] = activities;
    expect((await resetPhq()).success).toBe(true);
    expect(await deletedRequests()).toEqual([`worksheet:${key}`, `worksheet:${second.key}`].sort());
    expect(await uploadWorksheetTo(id, key ?? "")).toMatchObject({ error: "UPLOAD_ACTIVITY_NOT_FOUND" });

    const phq = await createTestPhqResult(ids.student, ids.term, users.schoolAdmin.id);
    const activity = await createTestActivityProgress(ids.student, phq.id, 1, { status: "in_progress" });
    expect(await uploadWorksheetTo(activity.id, key ?? "")).toMatchObject({ error: "UPLOAD_REQUEST_DELETED" });
    expect(await prisma.worksheetUpload.count({ where: { activityProgressId: activity.id } })).toBe(0);
    expect(await uploadWorksheetTo(activity.id, randomUUID())).toMatchObject({ success: true });
});

describe.each([["activity", () => resetActivity(0)], ["PHQ", () => resetPhq()]] as const)(
    "%s reset", (_name, reset) => {
        it.each([
            ["uploadDeletionTombstone", "createMany"], ["fileDeletionOutbox", "createMany"], ["systemAdminEvent", "create"],
        ] as const)("rolls back completely when the %s write fails", async (model, method) => {
            const before = await state();
            const fault = failAfterWrite(model, method);
            await expect(reset()).rejects.toThrow("Synthetic failure");
            fault.mockRestore();
            expect(await state()).toEqual(before);
            expect(existing()).toEqual(allUrls().sort());
        });

        it("stays successful with its jobs queued when cache invalidation fails", async () => {
            breakCache();
            expect((await reset()).success).toBe(true);
            expect(await jobs()).toHaveLength(3);
            expect(console.error).toHaveBeenCalled();
        });
    },
);

it("retries a queued file after a filesystem failure", async () => {
    const { fileUrl } = activities[2];
    const path = pathOf(fileUrl);
    await rm(path);
    await mkdir(path);
    expect((await resetActivity(2)).success).toBe(true);
    await makeJobsDue();
    await drainOutbox();
    const job = await prisma.fileDeletionOutbox.findUniqueOrThrow({ where: { fileUrl } });
    expect(job).toMatchObject({ attempts: 1, processedAt: null });

    await rm(path, { recursive: true });
    await writeFile(path, "restored");
    await makeJobsDue();
    await drainOutbox();
    expect(existsSync(path)).toBe(false);
    expect((await prisma.fileDeletionOutbox.findUniqueOrThrow({ where: { fileUrl } })).processedAt).not.toBeNull();
});

it.each([
    ["one millisecond", 1],
    ["an hour", 60 * 60 * 1_000],
])("leaves a job scheduled %s ahead until the worker's clock reaches it", async (_name, aheadMs) => {
    const { fileUrl } = activities[2];
    const nextAttemptAt = new Date("2031-01-01T00:00:00.000Z");
    expect((await resetActivity(2)).success).toBe(true);
    await prisma.fileDeletionOutbox.update({ where: { fileUrl }, data: { nextAttemptAt } });
    const job = () => prisma.fileDeletionOutbox.findUniqueOrThrow({ where: { fileUrl } });
    const before = await job();
    // Only the worker's `Date` is fixed. Timers and the database keep running.
    vi.useFakeTimers({ toFake: ["Date"], now: nextAttemptAt.getTime() - aheadMs });
    try {
        await processFileDeletionOutbox(100);
        expect(await job()).toEqual(before);
        expect(existsSync(pathOf(fileUrl))).toBe(true);

        vi.setSystemTime(nextAttemptAt);
        await processFileDeletionOutbox(100);
        expect((await job()).processedAt).toEqual(nextAttemptAt);
        expect(existsSync(pathOf(fileUrl))).toBe(false);
    } finally {
        vi.useRealTimers();
    }
});
