import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { LATEST_CARE_RECORD_ONLY_MESSAGE } from "@/lib/actions/care-record-current-policy";
import { createMockUsers, mockSession, setupAuthMocks } from "./helpers/auth-mock";
import {
    createTestAcademicYear,
    createTestPhqResult,
    createTestSchool,
    createTestStudent,
    createTestTeacher,
    createTestUser,
} from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";
import { runContenders } from "./helpers/contention";

setupAuthMocks();
const { createHomeVisit, deleteHomeVisit } = await import("@/lib/actions/home-visit.actions");
const { createCounselingSession } = await import("@/lib/actions/counseling.actions");
const { deleteSystemAdminCareRecord } = await import("@/lib/actions/system-admin.actions");

const users = createMockUsers("care-access");
const teacherId = users.classTeacher.id;
const advisoryClass = "ม.2/5";
const NO_ACCESS = "ไม่มีสิทธิ์เข้าถึงข้อมูลนี้";
const WRONG_CLASS = "คุณสามารถเข้าถึงข้อมูลได้เฉพาะนักเรียนในห้องที่คุณดูแลเท่านั้น";
const DISABLED = "ข้อมูลนักเรียนนี้ถูกปิดใช้งานแล้ว";
const READONLY = ERROR_MESSAGES.role.systemAdminReadonly("แก้ไขข้อมูล");
let schoolId: string;
let otherSchoolId: string;
let studentId: string;
let termId: string;
let visitId: string;
let visitKey: string;
let sessionId: string;
let sessionKey: string;
let fileUrls: string[];

const createVisit = (idempotencyKey = visitKey) => createHomeVisit({
    studentId, academicYearId: termId, idempotencyKey,
    visitDate: new Date("2024-06-01"), description: "เยี่ยมบ้านสังเคราะห์",
});
const createSession = (idempotencyKey = sessionKey) => createCounselingSession({
    studentId, academicYearId: termId, idempotencyKey,
    sessionDate: new Date("2024-06-01"), counselorName: "ครูทดสอบ", summary: "บันทึกสังเคราะห์",
});
/** Everything a rejected request must leave exactly as it was. */
const state = async () => ({
    visits: await prisma.homeVisit.findMany({ where: { studentId }, include: { photos: true }, orderBy: { id: "asc" } }),
    sessions: await prisma.counselingSession.findMany({ where: { studentId }, orderBy: { id: "asc" } }),
    visitReceipts: await prisma.homeVisitCreationReceipt.findMany({ where: { key: visitKey } }),
    sessionReceipts: await prisma.counselingCreationReceipt.findMany({ where: { key: sessionKey } }),
    outbox: await prisma.fileDeletionOutbox.count({ where: { fileUrl: { in: fileUrls } } }),
});

type Run = (callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object) => Promise<unknown>;
function interceptAttempt(wrap: (transaction: Run, ...args: Parameters<Run>) => Promise<unknown>) {
    const transaction = prisma.$transaction.bind(prisma) as unknown as Run;
    return vi.spyOn(prisma, "$transaction").mockImplementationOnce(
        ((...args: Parameters<Run>) => wrap(transaction, ...args)) as never,
    );
}
/** Commits a change after the action's own checks, before its transaction. */
const changeBeforeTransaction = (change: () => Promise<unknown>) =>
    interceptAttempt(async (transaction, callback, options) => {
        await change();
        return transaction(callback, options);
    });

const updateTeacher = (data: Prisma.UserUpdateInput) => prisma.user.update({ where: { id: teacherId }, data });
const updateStudent = (data: Prisma.StudentUpdateInput) => prisma.student.update({ where: { id: studentId }, data });
const reassign = () => updateTeacher({ teacher: { update: { advisoryClass: "ม.3/1" } } });
const revocations: [string, () => Promise<unknown>, string][] = [
    ["the teacher moves to another class", reassign, WRONG_CLASS],
    ["the teacher moves to another school",
        () => updateTeacher({ school: { connect: { id: otherSchoolId } } }), WRONG_CLASS],
    ["the account becomes a read-only system admin", () => updateTeacher({ role: "system_admin" }), READONLY],
    ["the account is closed", () => updateTeacher({ deletedAt: new Date() }), NO_ACCESS],
    ["the school is disabled",
        () => prisma.school.update({ where: { id: schoolId }, data: { disabledAt: new Date() } }), DISABLED],
    ["the student moves to another class", () => updateStudent({ class: "ม.3/1" }), WRONG_CLASS],
    ["the student moves to another school",
        () => updateStudent({ school: { connect: { id: otherSchoolId } } }), WRONG_CLASS],
    ["the student is disabled", () => updateStudent({ disabledAt: new Date() }), DISABLED],
];
const actions: [string, () => Promise<object>][] = [
    ["home visit deletion", () => deleteHomeVisit(visitId)],
    ["home visit replay", () => createVisit()],
    ["counseling replay", () => createSession()],
    ["home visit creation", () => createVisit(crypto.randomUUID())],
    ["counseling creation", () => createSession(crypto.randomUUID())],
];

beforeEach(async () => {
    [visitKey, sessionKey] = [crypto.randomUUID(), crypto.randomUUID()];
    schoolId = (await createTestSchool()).id;
    otherSchoolId = (await createTestSchool()).id;
    await createTestUser(users.systemAdmin);
    await createTestUser(users.schoolAdmin, schoolId);
    await createTestUser(users.classTeacher, schoolId);
    await createTestTeacher(teacherId, { advisoryClass });
    termId = (await createTestAcademicYear({ year: 2881 })).id;
    studentId = (await createTestStudent(schoolId, { class: advisoryClass })).id;
    await createTestPhqResult(studentId, termId, users.schoolAdmin.id);
    mockSession(users.classTeacher);

    const visit = await createVisit();
    const session = await createSession();
    if (visit.status !== "success" || !session.success) throw new Error("Expected both records");
    visitId = visit.visitId;
    sessionId = session.session.id;
    fileUrls = [1, 2].map((slot) => `/api/uploads/home-visits/${visitId}-${slot}.png`);
    await prisma.homeVisitPhoto.createMany({
        data: fileUrls.map((fileUrl, index) => ({
            homeVisitId: visitId, slot: index + 1, fileUrl, fileName: "synthetic.png", fileType: "image/png", fileSize: 1,
        })),
    });
});
afterEach(async () => {
    vi.restoreAllMocks();
    await prisma.fileDeletionOutbox.deleteMany({ where: { fileUrl: { in: fileUrls } } });
    await prisma.homeVisitCreationReceipt.deleteMany({ where: { key: visitKey } });
    await prisma.counselingCreationReceipt.deleteMany({ where: { key: sessionKey } });
    await prisma.systemAdminEvent.deleteMany({ where: { actorUserId: users.systemAdmin.id } });
    await cleanupAll();
});

describe.each(actions)("%s", (_action, act) => {
    it.each(revocations)("is refused without a trace when %s before its transaction", async (_name, revoke, message) => {
        const before = await state();
        changeBeforeTransaction(revoke);
        const result = await act();
        expect(result).toMatchObject({ message });
        expect(result).not.toMatchObject({ success: true });
        expect(result).not.toMatchObject({ status: "success" });
        for (const secret of [visitId, sessionId, ...fileUrls]) expect(JSON.stringify(result)).not.toContain(secret);
        expect(await state()).toEqual(before);
    });

    it("checks access again when an attempt is retried", async () => {
        const before = await state();
        const attempts = interceptAttempt(async (transaction, callback, options) => {
            await transaction(async (tx) => {
                await callback(tx);
                throw new Error("Synthetic rollback");
            }, options).catch(() => undefined);
            await reassign();
            throw new Prisma.PrismaClientKnownRequestError("Synthetic", { code: "P2034", clientVersion: "test" });
        });
        expect(await act()).toMatchObject({ message: WRONG_CLASS });
        expect(attempts).toHaveBeenCalledTimes(2);
        expect(await state()).toEqual(before);
    });

    it("uses the stored role instead of a stale privileged session", async () => {
        const before = await state();
        // A former school admin of this school who now teaches another class.
        await updateTeacher({ teacher: { update: { advisoryClass: "ม.3/1" } } });
        mockSession({ ...users.classTeacher, role: "school_admin" });
        expect(await act()).toMatchObject({ message: WRONG_CLASS });
        mockSession(users.systemAdmin);
        expect(await act()).toHaveProperty("message");
        expect(await state()).toEqual(before);
    });
});

describe("authorized requests", () => {
    it("replays both records after a refused replay, without another record", async () => {
        await reassign();
        expect(await createVisit()).toMatchObject({ status: "rejected" });
        expect(await createSession()).toMatchObject({ success: false });
        await updateTeacher({ teacher: { update: { advisoryClass } } });
        const before = await state();
        expect(await createVisit()).toMatchObject({ status: "success", visitId, replayed: true });
        expect(await createSession()).toMatchObject({ success: true, session: { id: sessionId }, replayed: true });
        expect(await state()).toEqual(before);
    });

    it("soft deletes the visit and queues its files once under concurrent requests", async () => {
        const results = await runContenders(
            (tx) => tx.$queryRaw`SELECT id FROM home_visits WHERE id = ${visitId} FOR UPDATE`,
            () => deleteHomeVisit(visitId), () => deleteHomeVisit(visitId),
        );
        expect(results.filter(({ success }) => success)).toHaveLength(1);
        expect(results.filter(({ success }) => !success)).toEqual([
            { success: false, message: "ไม่พบข้อมูลที่ต้องการลบ" },
        ]);
        const after = await state();
        expect(after.visits).toEqual([expect.objectContaining({
            deletedAt: expect.any(Date), deletedById: teacherId, deleteReason: "ผู้ใช้ลบบันทึกเยี่ยมบ้าน",
        })]);
        expect(after.visits[0].photos).toHaveLength(2);
        expect(after.outbox).toBe(2);
    });

    it("keeps an older term read-only", async () => {
        const newer = await createTestAcademicYear({ year: 2882 });
        changeBeforeTransaction(() => createTestPhqResult(studentId, newer.id, users.schoolAdmin.id));
        const before = await state();
        expect(await deleteHomeVisit(visitId)).toEqual({ success: false, message: LATEST_CARE_RECORD_ONLY_MESSAGE });
        expect(await state()).toEqual(before);
    });

    it("leaves the system admin's own deletion tools working", async () => {
        mockSession(users.systemAdmin);
        const { visits: [visit], sessions: [session] } = await state();
        for (const [type, record] of [["homeVisit", visit], ["counselingSession", session]] as const) {
            expect(await deleteSystemAdminCareRecord(type, {
                id: record.id, expectedUpdatedAt: record.updatedAt, reason: "ลบรายการสังเคราะห์",
            })).toMatchObject({ success: true });
        }
        const after = await state();
        expect(after.visits[0].deletedAt).not.toBeNull();
        expect(after.sessions[0].deletedAt).not.toBeNull();
        expect(after.outbox).toBe(0);
    });
});
