import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { createMockUsers, mockSession, setupAuthMocks } from "./helpers/auth-mock";
import {
    createTestAcademicYear,
    createTestActivityProgress,
    createTestPhqResult,
    createTestSchool,
    createTestStudent,
    createTestTeacher,
    createTestUser,
} from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";
import { runContenders } from "./helpers/contention";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { prisma } from "@/lib/database/prisma";

setupAuthMocks();

const { revalidatePath, updateTag } = await import("next/cache");
const { resetSystemActivityProgress } = await import(
    "@/lib/actions/system-admin/care-records-activity-reset"
);
const { submitTeacherAssessment, updateScheduledDate, updateTeacherNotes } =
    await import("@/lib/actions/activity/mutations");

const users = createMockUsers("activity-cas");
const advisoryClass = "ม.2/5";
const answers = (label: string) => ({
    internalProblems: `ภายใน ${label}`,
    externalProblems: `ภายนอก ${label}`,
    problemType: "internal" as const,
});
let studentId: string;
let phqResultId: string;
let activityId: string;
let nextId: string;

const load = (id = activityId) =>
    prisma.activityProgress.findUniqueOrThrow({ where: { id } });
const version = async () => (await load()).updatedAt.toISOString();
const activityLock = (tx: Prisma.TransactionClient) =>
    tx.$queryRaw`SELECT id FROM activity_progress WHERE id = ${activityId} FOR UPDATE`;
const addWorksheets = (count: number) => prisma.worksheetUpload.createMany({
    data: Array.from({ length: count }, (_, index) => ({
        activityProgressId: activityId,
        worksheetNumber: index + 1,
        fileName: "synthetic.png",
        fileUrl: `/api/uploads/worksheets/${activityId}-${index}.png`,
        fileType: "image/png",
        fileSize: 1,
    })),
});

beforeEach(async () => {
    const school = await createTestSchool();
    const otherSchool = await createTestSchool();
    await createTestUser(users.systemAdmin);
    await createTestUser(users.schoolAdmin, school.id);
    await createTestUser(users.classTeacher, school.id);
    await createTestUser(users.otherTeacher, otherSchool.id);
    await createTestTeacher(users.classTeacher.id, { advisoryClass });
    await createTestTeacher(users.otherTeacher.id, { advisoryClass });
    const term = await createTestAcademicYear({ year: 2791 });
    studentId = (await createTestStudent(school.id, { class: advisoryClass })).id;
    phqResultId = (await createTestPhqResult(studentId, term.id, users.classTeacher.id)).id;
    activityId = (await createTestActivityProgress(studentId, phqResultId, 1, {
        status: "pending_assessment",
    })).id;
    nextId = (await createTestActivityProgress(studentId, phqResultId, 2, { status: "locked" })).id;
    mockSession(users.classTeacher);
});

afterEach(async () => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    await cleanupAll();
});

describe("teacher notes", () => {
    it("saves sequential edits, each from the value the previous save returned", async () => {
        const before = await load();
        const first = await updateTeacherNotes(activityId, "ฉบับแรก\nบรรทัดที่สอง", null);
        if (!first.success) throw new Error(first.error);
        expect(first.data).toMatchObject({
            teacherNotes: "ฉบับแรก\nบรรทัดที่สอง", teacherId: users.classTeacher.id,
        });
        expect(first.data.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());

        mockSession(users.schoolAdmin);
        const second = await updateTeacherNotes(activityId, "ฉบับสอง", first.data.teacherNotes);
        expect(second.success).toBe(true);
        expect(await load()).toMatchObject({
            teacherNotes: "ฉบับสอง", teacherId: users.classTeacher.id,
        });
    });

    it("rejects a stale draft and returns the winning notes without writing", async () => {
        await updateTeacherNotes(activityId, "ฉบับที่ชนะ", null);
        const saved = await load();
        expect(await updateTeacherNotes(activityId, "ฉบับเก่า", null)).toEqual({
            success: false,
            code: "STALE_DATA",
            error: ERROR_MESSAGES.activity.staleData,
            latest: { teacherNotes: "ฉบับที่ชนะ" },
        });
        expect(await load()).toEqual(saved);
    });

    it("lets exactly one of two overlapping writers win", async () => {
        const results = await runContenders(activityLock,
            () => updateTeacherNotes(activityId, "ครู ก", null),
            () => updateTeacherNotes(activityId, "ครู ข", null),
        );
        const winner = results.findIndex((result) => result.success);
        const notes = ["ครู ก", "ครู ข"][winner];
        expect(results.filter((result) => result.success)).toHaveLength(1);
        expect(results[1 - winner]).toMatchObject({
            code: "STALE_DATA", latest: { teacherNotes: notes },
        });
        expect((await load()).teacherNotes).toBe(notes);
    });

    it("accepts a draft after the same activity is rescheduled", async () => {
        await updateScheduledDate(activityId, "2026-06-10", null);
        expect((await updateTeacherNotes(activityId, "ร่างที่เปิดไว้ก่อนนัด", null)).success).toBe(true);
        expect((await load()).scheduledDate?.toISOString()).toBe("2026-06-10T00:00:00.000Z");
    });

    it.each([undefined, 1])("rejects baseline %s without writing", async (baseline) => {
        const saved = await load();
        // An outdated client can call the action without the argument.
        expect(await updateTeacherNotes(activityId, "ไม่ควรบันทึก", baseline as never)).toEqual({
            success: false, error: ERROR_MESSAGES.activity.editBaselineRequired,
        });
        expect(await load()).toEqual(saved);
    });

    it("rejects other schools, other classes, system admins and historical screenings", async () => {
        const saved = await load();
        const attempt = () => updateTeacherNotes(activityId, "ไม่ควรบันทึก", null);
        mockSession(users.otherTeacher);
        expect((await attempt()).success).toBe(false);
        mockSession(users.systemAdmin);
        expect((await attempt()).success).toBe(false);
        mockSession(users.classTeacher);
        await prisma.teacher.update({
            where: { userId: users.classTeacher.id }, data: { advisoryClass: "ม.3/1" },
        });
        expect((await attempt()).success).toBe(false);
        await prisma.teacher.update({
            where: { userId: users.classTeacher.id }, data: { advisoryClass },
        });
        const newer = await createTestAcademicYear({ year: 2792 });
        await createTestPhqResult(studentId, newer.id, users.classTeacher.id);
        expect(await attempt()).toEqual({
            success: false, error: ERROR_MESSAGES.activity.latestOnly,
        });
        expect(await load()).toEqual(saved);
    });
});

describe("scheduled date", () => {
    const iso = (date: string) => `${date}T00:00:00.000Z`;
    const reschedule = (date: string, expected: string | null) =>
        updateScheduledDate(activityId, date, expected);
    const stored = async () => (await load()).scheduledDate?.toISOString() ?? null;

    it("saves a first date and then a change made from that exact value", async () => {
        const before = await load();
        expect(await reschedule("2026-06-10", null)).toEqual({ success: true });
        const first = await load();
        expect(first.scheduledDate?.toISOString()).toBe(iso("2026-06-10"));
        expect(first.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());
        expect(await reschedule("2026-06-12", iso("2026-06-10"))).toEqual({ success: true });
        expect(await stored()).toBe(iso("2026-06-12"));
    });

    it.each([null, "2026-06-01T00:00:00.000Z", "2026-06-01T08:15:30.123Z"])(
        "rejects a later save from the outdated baseline %s", async (opened) => {
            await prisma.activityProgress.update({
                where: { id: activityId }, data: { scheduledDate: opened },
            });
            expect(await reschedule("2026-06-10", opened)).toEqual({ success: true });
            const winner = await load();
            expect(await reschedule("2026-06-20", opened)).toEqual({
                success: false,
                code: "STALE_DATA",
                error: ERROR_MESSAGES.activity.staleData,
                latest: { scheduledDate: iso("2026-06-10") },
            });
            expect(await load()).toEqual(winner);
        },
    );

    it.each([null, "2026-06-01T08:15:30.123Z"])(
        "lets exactly one of two overlapping saves from baseline %s win", async (opened) => {
            await prisma.activityProgress.update({
                where: { id: activityId }, data: { scheduledDate: opened },
            });
            const dates = ["2026-06-10", "2026-06-20"];
            const results = await runContenders(activityLock,
                ...dates.map((date) => () => reschedule(date, opened)));
            const winner = results.findIndex((result) => result.success);
            expect(results.filter((result) => result.success)).toHaveLength(1);
            expect(results[1 - winner]).toMatchObject({
                code: "STALE_DATA", latest: { scheduledDate: iso(dates[winner]) },
            });
            expect(await stored()).toBe(iso(dates[winner]));
        },
    );

    it("treats the same day at another time as a different saved value", async () => {
        await prisma.activityProgress.update({
            where: { id: activityId }, data: { scheduledDate: "2026-06-01T08:15:30.123Z" },
        });
        expect(await reschedule("2026-06-10", iso("2026-06-01"))).toMatchObject({
            code: "STALE_DATA", latest: { scheduledDate: "2026-06-01T08:15:30.123Z" },
        });
    });

    it("ignores a notes edit made while the date editor was open", async () => {
        await updateTeacherNotes(activityId, "บันทึกระหว่างเลือกวัน", null);
        expect(await reschedule("2026-06-10", null)).toEqual({ success: true });
        expect(await load()).toMatchObject({ teacherNotes: "บันทึกระหว่างเลือกวัน" });
    });

    it("invalidates an assessment that was opened before the date changed", async () => {
        await addWorksheets(2);
        const opened = await load();
        vi.spyOn(Date, "now").mockReturnValue(opened.updatedAt.getTime());
        expect(await reschedule("2026-06-10", null)).toEqual({ success: true });
        expect((await load()).updatedAt.getTime()).toBe(opened.updatedAt.getTime() + 1);
        expect(await submitTeacherAssessment(activityId, answers("เก่า"), opened.updatedAt.toISOString()))
            .toMatchObject({ code: "STALE_DATA" });
    });

    it.each([undefined, "", "2026-06-01", 1])("rejects baseline %s without writing", async (baseline) => {
        const saved = await load();
        expect(await updateScheduledDate(activityId, "2026-06-10", baseline as never)).toEqual({
            success: false, error: ERROR_MESSAGES.activity.editBaselineRequired,
        });
        expect(await load()).toEqual(saved);
    });

    it.each(["2026-02-30", "2026-13-01", "ไม่ใช่วันที่", ""])("rejects the date %s without writing", async (date) => {
        const saved = await load();
        expect((await reschedule(date, null)).success).toBe(false);
        expect(await load()).toEqual(saved);
    });

    it.each(["locked", "completed"] as const)(
        "rejects a save when the activity became %s, even inside a retry", async (status) => {
            const [result] = await runContenders(async (tx) => {
                await tx.activityProgress.update({ where: { id: activityId }, data: { status } });
            }, () => reschedule("2026-06-10", null));
            expect(result).toMatchObject({ success: false, refreshRequired: true });
            expect(result).not.toHaveProperty("code");
            expect(await stored()).toBeNull();
            expect(await reschedule("2026-06-10", null)).toEqual(result);
        },
    );

    it("rejects a historical screening and system admins", async () => {
        mockSession(users.systemAdmin);
        expect((await reschedule("2026-06-10", null)).success).toBe(false);
        mockSession(users.classTeacher);
        const newer = await createTestAcademicYear({ year: 2792 });
        await createTestPhqResult(studentId, newer.id, users.classTeacher.id);
        expect(await reschedule("2026-06-10", null)).toEqual({
            success: false, error: ERROR_MESSAGES.activity.latestOnly,
        });
        expect(await stored()).toBeNull();
    });

    it("reports the committed date when every cache invalidation fails", async () => {
        const tags = vi.mocked(updateTag).mockClear();
        const paths = vi.mocked(revalidatePath).mockClear();
        for (const invalidate of [tags, paths]) {
            invalidate.mockImplementation(() => { throw new Error("Synthetic cache outage"); });
        }
        try {
            expect(await reschedule("2026-06-10", null)).toEqual({ success: true });
        } finally {
            tags.mockReset();
            paths.mockReset();
        }
        expect(await stored()).toBe(iso("2026-06-10"));
    });
});

describe("teacher notes after an admin reset", () => {
    const admin = { id: users.systemAdmin.id, role: "system_admin" };
    /** Completes activity 1 and opens activity 2, as the teacher sees it. */
    async function openLaterActivity(teacherNotes: string | null): Promise<string> {
        const completed = await prisma.activityProgress.update({
            where: { id: activityId }, data: { status: "completed", completedAt: new Date() },
        });
        await prisma.activityProgress.update({
            where: { id: nextId }, data: { status: "in_progress", teacherNotes },
        });
        return completed.updatedAt.toISOString();
    }
    const reset = (expectedUpdatedAt: string) => resetSystemActivityProgress(
        { id: activityId, reason: "ทดสอบล้างผล", expectedUpdatedAt: new Date(expectedUpdatedAt) }, admin,
    );
    afterEach(async () => {
        await prisma.systemAdminEvent.deleteMany({ where: { targetId: activityId } });
    });

    it.each([null, "บันทึกเดิม"])("rejects a draft based on %s", async (opened) => {
        expect((await reset(await openLaterActivity(opened))).success).toBe(true);
        const locked = await load(nextId);
        expect(locked).toMatchObject({ status: "locked", teacherNotes: null, teacherId: null });
        expect(await updateTeacherNotes(nextId, "ร่างจากหน้าเก่า", opened)).toEqual({
            success: false, error: ERROR_MESSAGES.activity.notOpen, refreshRequired: true,
        });
        expect(await load(nextId)).toEqual(locked);
    });

    it("sees the lock on the attempt after a serialization failure", async () => {
        await openLaterActivity(null);
        const [result] = await runContenders(async (tx) => {
            await tx.activityProgress.update({
                where: { id: nextId }, data: { status: "locked", teacherId: null },
            });
        }, () => updateTeacherNotes(nextId, "ร่างจากหน้าเก่า", null));
        expect(result).toMatchObject({ success: false, refreshRequired: true });
        expect(await load(nextId)).toMatchObject({ status: "locked", teacherNotes: null, teacherId: null });
    });

    it("ends locked and empty in either order when a reset and a save overlap", async () => {
        const version = await openLaterActivity(null);
        const nextLock = (tx: Prisma.TransactionClient) =>
            tx.$queryRaw`SELECT id FROM activity_progress WHERE id = ${nextId} FOR UPDATE`;
        const [notes, resetResult] = await runContenders<{ success: boolean }>(nextLock,
            () => updateTeacherNotes(nextId, "บันทึกพร้อมการล้างผล", null),
            () => reset(version),
        );
        expect(resetResult.success).toBe(true);
        // A successful save happened before the reset, which then cleared it.
        expect(typeof notes.success).toBe("boolean");
        expect(await load(nextId)).toMatchObject({ status: "locked", teacherNotes: null, teacherId: null });
    });

    it.each(["in_progress", "pending_assessment", "completed"] as const)(
        "still accepts notes on a %s activity", async (status) => {
            await prisma.activityProgress.update({ where: { id: activityId }, data: { status } });
            expect((await updateTeacherNotes(activityId, "บันทึกปกติ", null)).success).toBe(true);
            expect(await load()).toMatchObject({ status, teacherNotes: "บันทึกปกติ", teacherId: users.classTeacher.id });
        },
    );
});

describe("teacher assessment", () => {
    it("completes the activity and unlocks the next one, then edits from the new version", async () => {
        await addWorksheets(2);
        const opened = await version();
        expect(await submitTeacherAssessment(activityId, answers("แรก"), opened)).toEqual({ success: true });
        const completed = await load();
        expect(completed).toMatchObject({ ...answers("แรก"), status: "completed", completedAt: expect.any(Date) });
        expect(await load(nextId)).toMatchObject({ status: "in_progress", unlockedAt: expect.any(Date) });

        expect(await submitTeacherAssessment(activityId, answers("แก้ไข"), await version()))
            .toEqual({ success: true });
        const edited = await load();
        expect(edited).toMatchObject({ ...answers("แก้ไข"), completedAt: completed.completedAt });

        for (const stale of [opened, completed.updatedAt.toISOString()]) {
            expect(await submitTeacherAssessment(activityId, answers("เก่า"), stale)).toMatchObject({
                success: false,
                code: "STALE_DATA",
                latest: { ...answers("แก้ไข"), updatedAt: edited.updatedAt.toISOString() },
            });
        }
        expect(await load()).toEqual(edited);
    });

    it("lets one of two overlapping submissions win and unlocks once", async () => {
        await addWorksheets(2);
        const opened = await version();
        const labels = ["ครู ก", "ครู ข"];
        const results = await runContenders(activityLock, ...labels.map((label) =>
            () => submitTeacherAssessment(activityId, answers(label), opened)));
        const winner = results.findIndex((result) => result.success);
        expect(results.filter((result) => result.success)).toHaveLength(1);
        expect(results[1 - winner]).toMatchObject({ code: "STALE_DATA" });
        expect(await load()).toMatchObject({ ...answers(labels[winner]), status: "completed" });
        expect((await load(nextId)).status).toBe("in_progress");
    });

    it("keeps both edits or reports a conflict when notes and an assessment overlap", async () => {
        await addWorksheets(2);
        const opened = await version();
        const [notes, assessment] = await runContenders<{ success: boolean }>(activityLock,
            () => updateTeacherNotes(activityId, "บันทึกพร้อมกัน", null),
            () => submitTeacherAssessment(activityId, answers("พร้อมกัน"), opened),
        );
        expect(notes.success).toBe(true);
        const saved = await load();
        expect(saved.teacherNotes).toBe("บันทึกพร้อมกัน");
        expect(saved.status).toBe(assessment.success ? "completed" : "pending_assessment");
        expect((await load(nextId)).status).toBe(assessment.success ? "in_progress" : "locked");
        if (!assessment.success) expect(assessment).toMatchObject({ code: "STALE_DATA" });
    });

    it("leaves completion, schedule and unlocking untouched for a stale first submission", async () => {
        await addWorksheets(2);
        const opened = await version();
        await updateTeacherNotes(activityId, "แก้ไขโดยครูอีกคน", null);
        const saved = await load();
        expect(await submitTeacherAssessment(activityId, answers("เก่า"), opened)).toMatchObject({
            code: "STALE_DATA", latest: { problemType: null, updatedAt: saved.updatedAt.toISOString() },
        });
        expect(await load()).toEqual(saved);
        expect(await load(nextId)).toMatchObject({ status: "locked", unlockedAt: null });
        expect(await prisma.worksheetUpload.count({ where: { activityProgressId: activityId } })).toBe(2);
    });

    it("rolls back the assessment when unlocking fails", async () => {
        await addWorksheets(2);
        const saved = await load();
        const transaction = prisma.$transaction.bind(prisma);
        vi.spyOn(prisma, "$transaction").mockImplementationOnce((async (
            callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object,
        ) => transaction(async (tx) => {
            vi.spyOn(tx.activityProgress, "findFirst").mockImplementationOnce(() => {
                throw new Error("Synthetic failure after the assessment write");
            });
            return callback(tx);
        }, options)) as never);
        expect((await submitTeacherAssessment(activityId, answers("ล้มเหลว"), saved.updatedAt.toISOString())).success)
            .toBe(false);
        expect(await load()).toEqual(saved);
        expect((await load(nextId)).status).toBe("locked");
    });

    it("advances the version for writes within one millisecond", async () => {
        await addWorksheets(2);
        const opened = await load();
        vi.spyOn(Date, "now").mockReturnValue(opened.updatedAt.getTime());
        expect((await submitTeacherAssessment(activityId, answers("หนึ่ง"), opened.updatedAt.toISOString())).success).toBe(true);
        expect((await load()).updatedAt.getTime()).toBe(opened.updatedAt.getTime() + 1);
        expect(await submitTeacherAssessment(activityId, answers("สอง"), opened.updatedAt.toISOString()))
            .toMatchObject({ code: "STALE_DATA" });
        expect((await updateTeacherNotes(activityId, "บันทึก", null)).success).toBe(true);
        expect((await load()).updatedAt.getTime()).toBe(opened.updatedAt.getTime() + 2);
    });

    it("keeps worksheet, round, screening, role and version guards", async () => {
        await addWorksheets(1);
        const saved = await load();
        const attempt = (expected: string = saved.updatedAt.toISOString()) =>
            submitTeacherAssessment(activityId, answers("ไม่ควรบันทึก"), expected);
        expect(await attempt()).toMatchObject({ success: false, error: expect.stringContaining("ใบงานให้ครบ 2") });
        for (const invalid of [undefined, "", "2026-06-01"]) {
            expect(await submitTeacherAssessment(activityId, answers("เก่า"), invalid as never)).toEqual({
                success: false, error: ERROR_MESSAGES.activity.editBaselineRequired,
            });
        }
        for (const user of [users.systemAdmin, users.otherTeacher]) {
            mockSession(user);
            expect((await attempt()).success).toBe(false);
        }
        mockSession(users.classTeacher);
        await prisma.phqResult.update({ where: { id: phqResultId }, data: { assessmentRound: 2 } });
        expect(await attempt()).toMatchObject({ error: ERROR_MESSAGES.activity.roundOneOnly });
        await prisma.phqResult.update({ where: { id: phqResultId }, data: { assessmentRound: 1 } });
        const newer = await createTestAcademicYear({ year: 2792 });
        await createTestPhqResult(studentId, newer.id, users.classTeacher.id);
        expect(await attempt()).toMatchObject({ error: ERROR_MESSAGES.activity.latestOnly });
        expect(await load()).toEqual(saved);
    });
});
