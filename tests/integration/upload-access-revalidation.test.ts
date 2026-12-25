import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import type { Prisma } from "@prisma/client";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { createActiveStudentReferral } from "@/lib/services/student-referral-command";
import { mockSession } from "./helpers/auth-mock";
import { runContenders } from "./helpers/contention";
import { createTestPhqResult } from "./helpers/seed";
import {
    cleanUploadFixture, filesIn, ids, interceptTransactions, photoFlow, removeSandbox, seedFile,
    seedUploadFixture, users, worksheetFlow, type UploadFlow,
} from "./helpers/upload-fixture";

const teacherId = users.classTeacher.id;
const updateTeacher = (data: Prisma.UserUpdateInput) => prisma.user.update({ where: { id: teacherId }, data });
const updateStudent = (data: Prisma.StudentUpdateInput) =>
    prisma.student.update({ where: { id: ids.student }, data });
const refer = async () => expect(await createActiveStudentReferral({
    studentId: ids.student, fromTeacherUserId: teacherId, toTeacherUserId: users.schoolAdmin.id,
})).not.toBeNull();

type Change = [string, () => Promise<unknown>];
const accessChanges: Change[] = [
    ["the teacher moves to another class",
        () => updateTeacher({ teacher: { update: { advisoryClass: "ม.3/1" } } })],
    ["the teacher moves to another school",
        () => updateTeacher({ school: { connect: { id: ids.otherSchool } } })],
    ["the teacher becomes a read-only system admin", () => updateTeacher({ role: "system_admin" })],
    ["the account is closed", () => updateTeacher({ deletedAt: new Date() })],
    ["the account is deleted", () => prisma.user.delete({ where: { id: teacherId } })],
    ["the student moves to another class", () => updateStudent({ class: "ม.3/1" })],
    ["the student leaves", () => updateStudent({ status: "TRANSFERRED" })],
    ["the student is disabled", () => updateStudent({ disabledAt: new Date() })],
    ["the school is disabled",
        () => prisma.school.update({ where: { id: ids.school }, data: { disabledAt: new Date() } })],
    ["a newer screening term becomes current",
        () => createTestPhqResult(ids.student, ids.nextTerm, users.schoolAdmin.id)],
];
const flows: [UploadFlow, Change[]][] = [
    [worksheetFlow, [...accessChanges, ["the student is referred onward", refer]]],
    [photoFlow, [...accessChanges, ["the visit is soft-deleted",
        () => prisma.homeVisit.update({ where: { id: ids.visit }, data: { deletedAt: new Date() } })]]],
];

beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await seedUploadFixture();
});
afterEach(async () => {
    vi.restoreAllMocks();
    await cleanUploadFixture();
});
afterAll(removeSandbox);

/** Commits a change just before the first transaction for which `when` holds. */
function commitBeforeTransaction(change: () => Promise<unknown>, when = async () => true): () => boolean {
    let started = false;
    let done = false;
    interceptTransactions(async (run, callback) => {
        if (!started && (await when())) {
            started = true;
            await change();
            done = true;
        }
        return run(callback);
    });
    return () => done;
}

const activity = () => prisma.activityProgress.findUniqueOrThrow({ where: { id: ids.activity } });

describe.each(flows)("$name", (flow, changes) => {
    const seedStored = async (key?: string) => {
        const fileUrl = await seedFile(flow.folder);
        const { id } = await flow.insert(prisma, 1, fileUrl, key);
        return { id, fileUrl };
    };
    /** The refused caller learns nothing, and stored data and files are unchanged. */
    async function expectRefused(
        reply: { success: boolean; message: string }, stored: { id: string; fileUrl: string }[], before: object,
    ): Promise<void> {
        expect(reply.success).toBe(false);
        // A deliberate refusal, not a generic failure.
        expect(reply.message).not.toMatch(/เกิดข้อผิดพลาด|ไม่สามารถบันทึก|ยังยืนยันผล/);
        for (const { id, fileUrl } of stored) {
            expect(JSON.stringify(reply)).not.toContain(id);
            expect(JSON.stringify(reply)).not.toContain(basename(fileUrl));
        }
        expect((await flow.rows()).map(({ id }) => id)).toEqual(stored.map(({ id }) => id));
        expect(await filesIn(flow.folder)).toEqual(stored.map(({ fileUrl }) => basename(fileUrl)));
        expect(await prisma.fileDeletionOutbox.count({
            where: { fileUrl: { in: stored.map(({ fileUrl }) => fileUrl) } },
        })).toBe(0);
        expect(await activity()).toEqual(before);
    }

    it.each(changes)("rejects an upload whose file is already written when %s", async (_name, change) => {
        const before = await activity();
        const changed = commitBeforeTransaction(change, async () => (await filesIn(flow.folder)).length > 0);
        const reply = await flow.upload(randomUUID());
        expect(changed()).toBe(true);
        await expectRefused(reply, [], before);
    });

    it.each(changes)("rejects a deletion when %s", async (_name, change) => {
        const stored = await seedStored();
        const before = await activity();
        const changed = commitBeforeTransaction(change);
        const reply = await flow.remove(stored.id);
        expect(changed()).toBe(true);
        await expectRefused(reply, [stored], before);
    });

    it.each(changes)("does not replay a stored upload when %s", async (_name, change) => {
        const key = randomUUID();
        const stored = await seedStored(key);
        const before = await activity();
        const changed = commitBeforeTransaction(change);
        const reply = await flow.upload(key);
        expect(changed()).toBe(true);
        await expectRefused(reply, [stored], before);
    });

    it("checks access again on the attempt that follows a slot conflict", async () => {
        const fileUrl = await seedFile(flow.folder);
        const before = await activity();
        let id = "";
        const [reply] = await runContenders(async (tx) => {
            // The waiting upload passed its first check. The revocation commits
            // together with the row that makes that attempt fail.
            id = (await flow.insert(tx, 1, fileUrl)).id;
            await tx.teacher.update({ where: { userId: teacherId }, data: { advisoryClass: "ม.3/1" } });
        }, () => flow.upload(randomUUID()));
        expect(reply).toMatchObject({ error: "UPLOAD_ACCESS_DENIED" });
        await expectRefused(reply, [{ id, fileUrl }], before);
    });

    it("rejects a request ID that belongs to another record", async () => {
        const key = randomUUID();
        const other = flow === worksheetFlow
            ? await prisma.activityProgress.create({
                data: { studentId: ids.student, phqResultId: ids.phq, activityNumber: 2, status: "in_progress" },
            })
            : await prisma.homeVisit.create({
                data: {
                    studentId: ids.student, academicYearId: ids.term, visitNumber: 2, visitDate: new Date("2024-06-02"),
                    description: "อีกครั้ง", teacherName: "ครูทดสอบ", teacherRole: "ครูประจำชั้น",
                },
            });
        const stored = await seedStored(key);
        await (flow === worksheetFlow
            ? prisma.worksheetUpload.update({ where: { id: stored.id }, data: { activityProgressId: other.id } })
            : prisma.homeVisitPhoto.update({ where: { id: stored.id }, data: { homeVisitId: other.id } }));
        const reply = await flow.upload(key);
        expect(reply).toMatchObject({ success: false, error: "UPLOAD_REQUEST_ID_INVALID" });
        expect(reply.fileUrl).toBeUndefined();
        expect(await filesIn(flow.folder)).toEqual([basename(stored.fileUrl)]);
    });
});

it("rejects a worksheet when its activity is submitted while the file is processed", async () => {
    commitBeforeTransaction(
        () => prisma.activityProgress.update({ where: { id: ids.activity }, data: { status: "completed" } }),
        async () => (await filesIn("worksheets")).length > 0,
    );
    expect(await worksheetFlow.upload(randomUUID())).toMatchObject({ error: "UPLOAD_ACTIVITY_COMPLETED" });
    expect(await filesIn("worksheets")).toEqual([]);
});

it("keeps activity referral rules out of home visits", async () => {
    await refer();
    expect((await photoFlow.upload(randomUUID())).success).toBe(true);
    expect((await worksheetFlow.upload(randomUUID())).success).toBe(false);
    mockSession(users.schoolAdmin);
    expect((await worksheetFlow.upload(randomUUID())).success).toBe(true);
});
