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
import { createActiveStudentReferral } from "@/lib/services/student-referral-command";

setupAuthMocks();

const { confirmActivityComplete, submitTeacherAssessment, updateScheduledDate, updateTeacherNotes } =
    await import("@/lib/actions/activity/mutations");

const users = createMockUsers("activity-access");
const advisoryClass = "ม.2/5";
const teacherId = users.classTeacher.id;
const answers = {
    internalProblems: "ภายใน", externalProblems: "ภายนอก", problemType: "internal" as const,
};
const DISABLED = "ข้อมูลนักเรียนนี้ถูกปิดใช้งานแล้ว";
const WRONG_CLASS = "คุณสามารถเข้าถึงข้อมูลได้เฉพาะนักเรียนในห้องที่คุณดูแลเท่านั้น";
const NO_ACCESS = "ไม่มีสิทธิ์เข้าถึงข้อมูลนี้";

let schoolId: string;
let otherSchoolId: string;
let studentId: string;
let termId: string;
let activityId: string;
let opened: string;

const records = () => prisma.activityProgress.findMany({
    where: { studentId }, orderBy: { activityNumber: "asc" }, include: { worksheetUploads: true },
});
async function seedStudent(code: string): Promise<{ student: string; activity: string }> {
    const student = (await createTestStudent(schoolId, { studentId: code, class: advisoryClass })).id;
    const phq = (await createTestPhqResult(student, termId, users.schoolAdmin.id)).id;
    const activity = (await createTestActivityProgress(student, phq, 1, { status: "pending_assessment" })).id;
    await createTestActivityProgress(student, phq, 2, { status: "locked" });
    await prisma.worksheetUpload.createMany({
        data: [1, 2].map((worksheetNumber) => ({
            activityProgressId: activity, worksheetNumber, fileName: "synthetic.png",
            fileUrl: `/api/uploads/worksheets/${activity}-${worksheetNumber}.png`,
            fileType: "image/png", fileSize: 1,
        })),
    });
    return { student, activity };
}

/** Commits a change after the action's own preflight, before its transaction. */
function commitBeforeTransaction(change: () => Promise<unknown>): void {
    const transaction = prisma.$transaction.bind(prisma);
    vi.spyOn(prisma, "$transaction").mockImplementationOnce((async (
        callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object,
    ) => {
        await change();
        return transaction(callback, options);
    }) as never);
}

const updateTeacher = (data: Prisma.UserUpdateInput) =>
    prisma.user.update({ where: { id: teacherId }, data });
const updateStudent = (data: Prisma.StudentUpdateInput) =>
    prisma.student.update({ where: { id: studentId }, data });
const refer = async () => expect(await createActiveStudentReferral({
    studentId, fromTeacherUserId: teacherId, toTeacherUserId: users.schoolAdmin.id,
})).not.toBeNull();

const mutations: [string, () => Promise<{ success: boolean; error?: string }>][] = [
    ["notes", () => updateTeacherNotes(activityId, "ไม่ควรบันทึก", null)],
    ["assessment", () => submitTeacherAssessment(activityId, answers, opened)],
    ["schedule", () => updateScheduledDate(activityId, "2026-07-01", null)],
    ["completion", () => confirmActivityComplete(activityId)],
];
const revocations: [string, () => Promise<unknown>, string][] = [
    ["the teacher moves to another class",
        () => updateTeacher({ teacher: { update: { advisoryClass: "ม.3/1" } } }), WRONG_CLASS],
    ["the teacher moves to another school",
        () => updateTeacher({ school: { connect: { id: otherSchoolId } } }), NO_ACCESS],
    ["the teacher becomes a read-only system admin",
        () => updateTeacher({ role: "system_admin" }), ERROR_MESSAGES.role.systemAdminReadonlyActivity],
    ["the account is closed", () => updateTeacher({ deletedAt: new Date() }), NO_ACCESS],
    ["the account is deleted",
        () => prisma.user.delete({ where: { id: teacherId } }), "ไม่พบข้อมูลโรงเรียน"],
    ["the student moves to another class", () => updateStudent({ class: "ม.3/1" }), WRONG_CLASS],
    ["the student moves to another school",
        () => updateStudent({ school: { connect: { id: otherSchoolId } } }), NO_ACCESS],
    ["the student leaves", () => updateStudent({ status: "TRANSFERRED" }),
        "นักเรียนสถานะย้ายออก ไม่สามารถทำกิจกรรมหรือบันทึกการช่วยเหลือต่อได้"],
    ["the student is disabled", () => updateStudent({ disabledAt: new Date() }), DISABLED],
    ["the school is disabled",
        () => prisma.school.update({ where: { id: schoolId }, data: { disabledAt: new Date() } }), DISABLED],
    ["the student is referred onward", refer, ERROR_MESSAGES.activity.classTeacherReferredLocked],
];

beforeEach(async () => {
    schoolId = (await createTestSchool()).id;
    otherSchoolId = (await createTestSchool()).id;
    await createTestUser(users.schoolAdmin, schoolId);
    await createTestUser(users.classTeacher, schoolId);
    await createTestTeacher(teacherId, { advisoryClass });
    await createTestTeacher(users.schoolAdmin.id, { advisoryClass: "ม.3/1" });
    termId = (await createTestAcademicYear({ year: 2793 })).id;
    ({ student: studentId, activity: activityId } = await seedStudent("ACCESS-1"));
    opened = (await records())[0].updatedAt.toISOString();
    mockSession(users.classTeacher);
});

afterEach(async () => {
    vi.restoreAllMocks();
    await cleanupAll();
});

describe.each(mutations)("%s after access changes", (_name, mutate) => {
    it.each(revocations)("is rejected without writing when %s", async (_change, revoke, error) => {
        const before = await records();
        commitBeforeTransaction(revoke);
        expect(await mutate()).toEqual({ success: false, error });
        expect(await records()).toEqual(before);
    });

    it("repeats the access check on a retry after a serialization failure", async () => {
        const transaction = vi.spyOn(prisma, "$transaction");
        let saved: Awaited<ReturnType<typeof records>> = [];
        const [result] = await runContenders(async (tx) => {
            // The waiting writer passed its first check. This row change makes
            // PostgreSQL abort that attempt, and the revocation commits with it.
            await tx.activityProgress.update({
                where: { id: activityId }, data: { scheduledDate: new Date("2026-06-10") },
            });
            await tx.teacher.update({ where: { userId: teacherId }, data: { advisoryClass: "ม.3/1" } });
            saved = await tx.activityProgress.findMany({
                where: { studentId }, orderBy: { activityNumber: "asc" }, include: { worksheetUploads: true },
            });
        }, mutate);
        // One blocker, one aborted attempt and one retry.
        expect(transaction).toHaveBeenCalledTimes(3);
        expect(result).toEqual({ success: false, error: WRONG_CLASS });
        expect(await records()).toEqual(saved);
    });
});

describe("conflict details", () => {
    it.each(mutations.slice(0, 3))("are not returned for %s once access is lost", async (_name, mutate) => {
        const secret = "ข้อความของครูคนอื่น";
        commitBeforeTransaction(async () => {
            await prisma.activityProgress.update({
                where: { id: activityId }, data: { teacherNotes: secret, internalProblems: secret, scheduledDate: new Date("2026-06-10") },
            });
            await updateTeacher({ teacher: { update: { advisoryClass: "ม.3/1" } } });
        });
        expect(await mutate()).toEqual({ success: false, error: WRONG_CLASS });
    });
});

describe("persisted role", () => {
    it("lets a school admin work on a referred student", async () => {
        await refer();
        mockSession(users.schoolAdmin);
        expect((await updateTeacherNotes(activityId, "ครูนางฟ้า", null)).success).toBe(true);
        const { updatedAt } = await prisma.activityProgress.findUniqueOrThrow({ where: { id: activityId } });
        expect(await submitTeacherAssessment(activityId, answers, updatedAt.toISOString())).toEqual({ success: true });
    });

    it("limits a demoted school admin to an advisory class despite an older session", async () => {
        mockSession(users.schoolAdmin);
        const before = await records();
        commitBeforeTransaction(() => prisma.user.update({
            where: { id: users.schoolAdmin.id }, data: { role: "class_teacher" },
        }));
        expect(await mutations[0][1]()).toEqual({ success: false, error: WRONG_CLASS });
        expect(await records()).toEqual(before);
    });
});

it("does not wait for work on another student", async () => {
    const other = await seedStudent("ACCESS-2");
    await prisma.$transaction(async (tx) => {
        await tx.activityProgress.update({ where: { id: activityId }, data: { teacherNotes: "กำลังแก้ไข" } });
        expect((await updateTeacherNotes(other.activity, "นักเรียนอีกคน", null)).success).toBe(true);
    });
});
