/**
 * Integration Test: Counseling Session
 *
 * Tests session number auto-increment and access control
 * using real Prisma + mocked auth.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { randomUUID } from "node:crypto";
import {
    setupAuthMocks,
    mockSession,
    mockUnauthenticated,
    createMockUsers,
} from "./helpers/auth-mock";
import {
    createTestSchool,
    createTestUser,
    createTestTeacher,
    createTestStudent,
    createTestAcademicYear,
    createTestPhqResult,
} from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";
import { prisma } from "@/lib/database/prisma";
import type { QueryResult } from "@/lib/actions/query-result";
import { LATEST_CARE_RECORD_ONLY_MESSAGE } from "@/lib/actions/care-record-current-policy";

function getQueryData<T>(result: QueryResult<T>): T {
    if (result.status === "success" || result.status === "empty") return result.data;
    throw new Error(`Expected query data, received ${result.status}`);
}

setupAuthMocks();

const USERS = createMockUsers("cs");
const keys: string[] = [];

function newKey(): string {
    const key = randomUUID();
    keys.push(key);
    return key;
}

const { createCounselingSession, getCounselingSessions } =
    await import("@/lib/actions/counseling.actions");
const { revalidatePath } = await import("next/cache");

describe("Integration: Counseling Sessions", () => {
    let studentId: string;
    let academicYearId: string;
    let historicalAcademicYearId: string;
    let historicalAcademicYearStartDate: Date;
    let academicYearStartDate: Date;
    let academicYearEndDate: Date;
    let schoolId: string;

    beforeAll(async () => {
        const school = await createTestSchool();
        schoolId = school.id;
        const academicYear = await createTestAcademicYear({
            year: 2598,
            semester: 2,
        });
        const historicalAcademicYear = await createTestAcademicYear({
            year: 2597,
            semester: 2,
        });
        academicYearId = academicYear.id;
        historicalAcademicYearId = historicalAcademicYear.id;
        historicalAcademicYearStartDate = historicalAcademicYear.startDate;
        academicYearStartDate = academicYear.startDate;
        academicYearEndDate = academicYear.endDate;

        USERS.classTeacher.schoolId = school.id;

        await createTestUser(USERS.classTeacher, school.id);

        await createTestTeacher(USERS.classTeacher.id, {
            advisoryClass: "ม.2/5",
        });

        const student = await createTestStudent(school.id, { class: "ม.2/5" });
        studentId = student.id;
        await createTestPhqResult(
            student.id,
            academicYear.id,
            USERS.classTeacher.id,
        );
    });

    afterAll(async () => {
        await prisma.counselingCreationReceipt.deleteMany({ where: { key: { in: keys } } });
        await prisma.counselingSession
            .deleteMany({ where: { studentId } })
            .catch(() => {});
        await cleanupAll();
    });

    describe("Session Number Auto-Increment", () => {
        it("first session should have sessionNumber = 1", async () => {
            mockSession(USERS.classTeacher);
            const result = await createCounselingSession({
                idempotencyKey: newKey(),
                studentId,
                academicYearId,
                sessionDate: addDays(academicYearStartDate, 1),
                counselorName: "ครูทดสอบ",
                summary: "Session 1 notes",
            });
            expect(result.success).toBe(true);
            expect(result.session?.sessionNumber).toBe(1);
        });

        it("second session should have sessionNumber = 2", async () => {
            mockSession(USERS.classTeacher);
            const result = await createCounselingSession({
                idempotencyKey: newKey(),
                studentId,
                academicYearId,
                sessionDate: addDays(academicYearStartDate, 2),
                counselorName: "ครูทดสอบ",
                summary: "Session 2 notes",
            });
            expect(result.success).toBe(true);
            expect(result.session?.sessionNumber).toBe(2);
        });

        it("third session should have sessionNumber = 3", async () => {
            mockSession(USERS.classTeacher);
            const result = await createCounselingSession({
                idempotencyKey: newKey(),
                studentId,
                academicYearId,
                sessionDate: addDays(academicYearStartDate, 3),
                counselorName: "ครูทดสอบ",
                summary: "Session 3 notes",
            });
            expect(result.success).toBe(true);
            expect(result.session?.sessionNumber).toBe(3);
        });

        it("should not reuse the latest soft-deleted session number", async () => {
            mockSession(USERS.classTeacher);
            await prisma.counselingSession.updateMany({
                where: { studentId, sessionNumber: 3 },
                data: { deletedAt: new Date() },
            });

            const result = await createCounselingSession({
                idempotencyKey: newKey(),
                studentId,
                academicYearId,
                sessionDate: addDays(academicYearStartDate, 4),
                counselorName: "ครูทดสอบ",
                summary: "Session after soft delete",
            });

            expect(result.success).toBe(true);
            expect(result.session?.sessionNumber).toBe(4);
        });
    });

    describe("Current academic care context", () => {
        it("rejects creating counseling in a historical academic term", async () => {
            mockSession(USERS.classTeacher);

            const result = await createCounselingSession({
                idempotencyKey: newKey(),
                studentId,
                academicYearId: historicalAcademicYearId,
                sessionDate: addDays(historicalAcademicYearStartDate, 5),
                counselorName: "ครูทดสอบ",
                summary: "ไม่ควรเพิ่มข้อมูลย้อนหลัง",
            });

            expect(result).toEqual({
                success: false,
                message: LATEST_CARE_RECORD_ONLY_MESSAGE,
            });
            await expect(
                prisma.counselingSession.count({
                    where: {
                        studentId,
                        academicYearId: historicalAcademicYearId,
                    },
                }),
            ).resolves.toBe(0);
        });

        it("rejects a session date outside the selected academic term", async () => {
            mockSession(USERS.classTeacher);

            const result = await createCounselingSession({
                idempotencyKey: newKey(),
                studentId,
                academicYearId,
                sessionDate: addDays(academicYearEndDate, 1),
                counselorName: "ครูทดสอบ",
                summary: "วันที่อยู่นอกช่วงปีการศึกษา",
            });

            expect(result).toEqual({
                success: false,
                message: "วันที่ให้คำปรึกษาต้องอยู่ในช่วงปี/เทอมที่เลือก",
            });
        });
    });

    describe("Session List", () => {
        it("should return all sessions for a student", async () => {
            mockSession(USERS.classTeacher);
            const result = getQueryData(await getCounselingSessions(studentId));
            expect(Array.isArray(result.sessions)).toBe(true);
            expect(result.sessions.length).toBeGreaterThanOrEqual(3);
            expect(result.pagination.total).toBeGreaterThanOrEqual(3);
        });

        it("should include legacy sessions without academicYearId via date-range fallback", async () => {
            mockSession(USERS.classTeacher);

            await prisma.counselingSession.create({
                data: {
                    studentId,
                    sessionNumber: 999,
                    sessionDate: new Date("2026-04-30T12:00:00"),
                    counselorName: "ครู legacy",
                    summary: "legacy session without academic year",
                    createdById: USERS.classTeacher.id,
                },
            });

            const result = getQueryData(
                await getCounselingSessions(studentId, {
                    academicYearId,
                    dateRange: {
                        startDate: new Date("2026-04-01T00:00:00"),
                        endDate: new Date("2026-04-30T23:59:59.999"),
                    },
                }),
            );

            expect(
                result.sessions.some(
                    (session) => session.sessionNumber === 999,
                ),
            ).toBe(true);
        });
    });

    function requestFor(summary: string): Parameters<typeof createCounselingSession>[0] {
        return {
            idempotencyKey: newKey(),
            studentId,
            academicYearId,
            sessionDate: addDays(academicYearStartDate, 5),
            counselorName: "ครูทดสอบ",
            summary,
        };
    }

    it("replays the original commit when its response is lost", async () => {
        mockSession(USERS.classTeacher);
        const request = requestFor("Synthetic lost response");
        const where = { studentId, summary: request.summary };

        await createCounselingSession(request); // Discard the committed response.
        const committed = await prisma.counselingSession.findFirstOrThrow({ where });
        await expect(prisma.counselingSession.count({ where })).resolves.toBe(1);

        const replay = await createCounselingSession(request);
        await expect(prisma.counselingSession.count({ where })).resolves.toBe(1);
        expect(replay).toMatchObject({
            success: true,
            replayed: true,
            session: { id: committed.id, sessionNumber: committed.sessionNumber },
        });
    });

    it("replays all concurrent identical requests from one committed row", async () => {
        mockSession(USERS.classTeacher);
        const request = requestFor("Concurrent identical requests");
        const results = await Promise.all(Array.from({ length: 6 }, () => createCounselingSession(request)));
        const rows = await prisma.counselingSession.findMany({ where: { studentId, summary: request.summary } });
        expect(rows).toHaveLength(1);
        expect(results.filter((result) => result.success && !result.replayed)).toHaveLength(1);
        for (const result of results) {
            expect(result).toMatchObject({
                success: true,
                session: { id: rows[0].id, sessionNumber: rows[0].sessionNumber, academicYearId },
            });
        }
    });

    it("rejects concurrent and sequential changes to a previously submitted payload", async () => {
        mockSession(USERS.classTeacher);
        const first = requestFor("Concurrent conflict A");
        const second = { ...first, summary: "Concurrent conflict B" };
        const results = await Promise.all([createCounselingSession(first), createCounselingSession(second)]);
        const winner = results.find((result) => result.success);
        if (!winner) throw new Error("Neither request was committed");
        expect(results.filter((result) => result.success)).toHaveLength(1);
        expect(results.find((result) => !result.success)).toMatchObject({ success: false, outcome: "conflict" });
        await expect(createCounselingSession({ ...first, counselorName: "ชื่อใหม่" }))
            .resolves.toMatchObject({ success: false, outcome: "conflict" });
        const rows = await prisma.counselingSession.findMany({
            where: { studentId, summary: { in: [first.summary, second.summary] } },
        });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject(winner.session);
        expect(rows[0].counselorName).toBe(first.counselorName);
    });

    it("allocates consecutive numbers for distinct keys with identical payloads", async () => {
        mockSession(USERS.classTeacher);
        const request = requestFor("Intentional identical creations");
        const before = await prisma.counselingSession.aggregate({ where: { studentId }, _max: { sessionNumber: true } });
        const next = (before._max.sessionNumber ?? 0) + 1;
        const results = await Promise.all([
            createCounselingSession(request),
            createCounselingSession({ ...request, idempotencyKey: newKey() }),
            createCounselingSession({ ...request, idempotencyKey: newKey() }),
        ]);
        const rows = await prisma.counselingSession.findMany({
            where: { studentId, summary: request.summary },
            orderBy: { sessionNumber: "asc" },
        });
        expect(rows.map((row) => row.sessionNumber)).toEqual([next, next + 1, next + 2]);
        expect(results.map((result) => result.session?.id).sort()).toEqual(rows.map((row) => row.id).sort());
    });

    it("can retry the same key after both writes roll back", async () => {
        mockSession(USERS.classTeacher);
        const request = requestFor("Rolled back creation");
        const transaction = prisma.$transaction.bind(prisma);
        const forceRollback = vi.spyOn(prisma, "$transaction").mockImplementationOnce(async (callback, options) => {
            if (typeof callback !== "function") throw new Error("Expected an interactive transaction");
            return transaction(async (tx) => {
                const result = await callback(tx);
                expect(result).toMatchObject({ success: true });
                throw new Error("Synthetic rollback after writes");
            }, options);
        });

        try {
            await expect(createCounselingSession(request)).resolves.toMatchObject({ success: false, outcome: "unknown" });
        } finally {
            forceRollback.mockRestore();
        }
        const where = { studentId, summary: request.summary };
        await expect(prisma.counselingSession.count({ where })).resolves.toBe(0);
        await expect(prisma.counselingCreationReceipt.findUnique({ where: { key: request.idempotencyKey } }))
            .resolves.toBeNull();
        await expect(createCounselingSession(request)).resolves.toMatchObject({ success: true });
        await expect(prisma.counselingSession.count({ where })).resolves.toBe(1);
    });

    it("replays the same identity after an edit and consumes the key through soft and hard deletion", async () => {
        mockSession(USERS.classTeacher);
        const request = requestFor("Original counseling text");
        const result = await createCounselingSession(request);
        if (!result.success) throw new Error("Creation failed");
        const { id, sessionNumber } = result.session;
        await prisma.counselingSession.update({ where: { id }, data: { summary: "Corrected by admin" } });
        await expect(createCounselingSession(request)).resolves.toMatchObject({
            success: true,
            replayed: true,
            session: { id, sessionNumber, summary: "Corrected by admin" },
        });

        const deletedAt = new Date();
        await prisma.counselingSession.update({ where: { id }, data: { deletedAt } });
        const softDeleted = await createCounselingSession(request);
        expect(softDeleted).toMatchObject({ success: false, outcome: "unavailable" });
        expect(softDeleted).not.toHaveProperty("session");
        await expect(prisma.counselingSession.findUnique({ where: { id } })).resolves.toMatchObject({
            deletedAt, summary: "Corrected by admin",
        });
        await prisma.counselingSession.delete({ where: { id } });
        await expect(createCounselingSession(request)).resolves.toEqual(softDeleted);
        await expect(prisma.counselingSession.count({
            where: { studentId, summary: { in: [request.summary, "Corrected by admin"] } },
        })).resolves.toBe(0);
    });

    it("validates missing and malformed identities at the action boundary", async () => {
        mockSession(USERS.classTeacher);
        const { idempotencyKey, ...request } = requestFor("Invalid identity");
        // @ts-expect-error Exercise an old client calling the runtime action.
        await expect(createCounselingSession(request)).resolves.toMatchObject({ success: false });
        await expect(createCounselingSession({ ...request, idempotencyKey: idempotencyKey + "0" }))
            .resolves.toMatchObject({ success: false });
        await expect(prisma.counselingSession.count({ where: { studentId, summary: request.summary } }))
            .resolves.toBe(0);
    });

    it("enforces key uniqueness across students and retains the receipt after cascading deletion", async () => {
        mockSession(USERS.classTeacher);
        const other = await createTestStudent(schoolId, { class: "ม.2/5" });
        await createTestPhqResult(other.id, academicYearId, USERS.classTeacher.id);
        const request = requestFor("Same key in two valid student scopes");
        const results = await Promise.all([
            createCounselingSession(request),
            createCounselingSession({ ...request, studentId: other.id }),
        ]);
        expect(results.filter((result) => result.success)).toHaveLength(1);
        expect(results.find((result) => !result.success)).not.toHaveProperty("session");
        const where = { summary: request.summary, studentId: { in: [studentId, other.id] } };
        await expect(prisma.counselingSession.count({ where })).resolves.toBe(1);

        const toDelete = { ...request, studentId: other.id, idempotencyKey: newKey() };
        const created = await createCounselingSession(toDelete);
        if (!created.success) throw new Error("Creation failed");
        await prisma.student.delete({ where: { id: other.id } });
        await expect(prisma.counselingSession.findUnique({ where: { id: created.session.id } })).resolves.toBeNull();
        await expect(createCounselingSession(toDelete)).resolves.toMatchObject({ success: false });
        await expect(createCounselingSession({ ...toDelete, studentId })).resolves.toMatchObject({ success: false });
        await expect(prisma.counselingCreationReceipt.findUnique({ where: { key: toDelete.idempotencyKey } }))
            .resolves.toMatchObject({ sessionId: created.session.id });
    });

    it("retains the receipt after account removal detaches the creator", async () => {
        const { schoolAdmin } = createMockUsers("cs-deleted");
        await createTestUser(schoolAdmin, schoolId);
        mockSession(schoolAdmin);
        const request = requestFor("Removed account");
        const created = await createCounselingSession(request);
        if (!created.success) throw new Error("Creation failed");
        await prisma.user.delete({ where: { id: schoolAdmin.id } });
        await expect(createCounselingSession(request)).resolves.toMatchObject({ success: false });
        mockSession(USERS.classTeacher);
        await expect(createCounselingSession(request)).resolves.toMatchObject({ success: false });
        await expect(prisma.counselingSession.findUnique({ where: { id: created.session.id } }))
            .resolves.toMatchObject({ createdById: null, summary: request.summary });
        await expect(prisma.counselingCreationReceipt.findUnique({ where: { key: request.idempotencyKey } }))
            .resolves.toMatchObject({ sessionId: created.session.id });
    });

    it("checks authentication, actor, school, student, term and current permissions before replay", async () => {
        mockSession(USERS.classTeacher);
        const request = requestFor("Scoped replay");
        await expect(createCounselingSession(request)).resolves.toMatchObject({ success: true });
        const sameSchoolStudent = await createTestStudent(schoolId, { class: "ม.2/5" });
        await createTestPhqResult(sameSchoolStudent.id, academicYearId, USERS.classTeacher.id);
        const otherSchool = await createTestSchool();
        const otherStudent = await createTestStudent(otherSchool.id, { class: "ม.2/5" });
        await createTestUser(USERS.schoolAdmin, schoolId);
        await createTestUser(USERS.otherTeacher, otherSchool.id);
        await createTestTeacher(USERS.otherTeacher.id, { advisoryClass: "ม.2/5" });
        await createTestPhqResult(otherStudent.id, academicYearId, USERS.otherTeacher.id);

        const scopedRejection = await createCounselingSession({ ...request, studentId: sameSchoolStudent.id });
        expect(scopedRejection).toMatchObject({ success: false });
        expect(scopedRejection).not.toHaveProperty("session");
        await expect(createCounselingSession({ ...request, academicYearId: historicalAcademicYearId }))
            .resolves.toEqual(scopedRejection);
        await expect(createCounselingSession({ ...request, studentId: otherStudent.id }))
            .resolves.toMatchObject({ success: false });

        mockSession(USERS.schoolAdmin);
        await expect(createCounselingSession(request)).resolves.toEqual(scopedRejection);
        mockSession(USERS.otherTeacher);
        await expect(createCounselingSession(request)).resolves.toMatchObject({ success: false });
        await expect(createCounselingSession({ ...request, studentId: otherStudent.id }))
            .resolves.toEqual(scopedRejection);
        mockSession(USERS.systemAdmin);
        await expect(createCounselingSession(request)).resolves.toMatchObject({ success: false });
        mockUnauthenticated();
        await expect(createCounselingSession(request)).resolves.toMatchObject({ success: false });
        await expect(createCounselingSession({ ...request, idempotencyKey: newKey() }))
            .resolves.toMatchObject({ success: false });

        mockSession(USERS.classTeacher);
        await prisma.teacher.update({ where: { userId: USERS.classTeacher.id }, data: { advisoryClass: "ม.2/6" } });
        try {
            const revoked = await createCounselingSession(request);
            expect(revoked).toMatchObject({ success: false });
            expect(revoked).not.toHaveProperty("session");
        } finally {
            await prisma.teacher.update({ where: { userId: USERS.classTeacher.id }, data: { advisoryClass: "ม.2/5" } });
        }
        await expect(prisma.counselingSession.count({ where: { summary: request.summary } })).resolves.toBe(1);
    });

    it("pins a fallback request to its committed term after the current term and latest screening change", async () => {
        mockSession(USERS.classTeacher);
        const request = { ...requestFor("Fallback-term replay"), academicYearId: undefined };
        const latestTerm = await createTestAcademicYear({ year: 2599, semester: 2 });
        const originallyCurrent = await prisma.academicYear.findMany({ where: { isCurrent: true }, select: { id: true } });
        await prisma.academicYear.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
        try {
            await prisma.academicYear.update({ where: { id: academicYearId }, data: { isCurrent: true } });
            const created = await createCounselingSession(request);
            if (!created.success) throw new Error("Creation failed");
            expect(created.session.academicYearId).toBe(academicYearId);
            await prisma.academicYear.update({ where: { id: academicYearId }, data: { isCurrent: false } });
            await prisma.academicYear.update({ where: { id: latestTerm.id }, data: { isCurrent: true } });
            const screening = await createTestPhqResult(studentId, latestTerm.id, USERS.classTeacher.id);
            try {
                await expect(createCounselingSession(request)).resolves.toMatchObject({
                    success: true, replayed: true, session: { id: created.session.id, academicYearId },
                });
                await expect(createCounselingSession({ ...request, academicYearId })).resolves.toMatchObject({
                    success: true, replayed: true, session: { id: created.session.id },
                });
                await expect(createCounselingSession({ ...request, academicYearId: latestTerm.id }))
                    .resolves.toMatchObject({ success: false });
                await expect(createCounselingSession({ ...request, academicYearId, idempotencyKey: newKey() }))
                    .resolves.toEqual({ success: false, message: LATEST_CARE_RECORD_ONLY_MESSAGE });
                await expect(prisma.counselingSession.count({ where: { studentId, summary: request.summary } }))
                    .resolves.toBe(1);
            } finally {
                await prisma.phqResult.delete({ where: { id: screening.id } });
            }
        } finally {
            await prisma.academicYear.updateMany({ where: { id: { in: [academicYearId, latestTerm.id] } }, data: { isCurrent: false } });
            await prisma.academicYear.updateMany({
                where: { id: { in: originallyCurrent.map(({ id }) => id) } },
                data: { isCurrent: true },
            });
        }
    });

    it("retries cache revalidation after a successful commit without writing again", async () => {
        mockSession(USERS.classTeacher);
        const request = requestFor("Post-commit cache failure");
        const revalidate = vi.mocked(revalidatePath);
        revalidate.mockClear();
        revalidate.mockImplementationOnce(() => { throw new Error("Synthetic cache failure"); });
        await expect(createCounselingSession(request)).resolves.toMatchObject({ success: false, outcome: "unknown" });
        const where = { studentId, summary: request.summary };
        const committed = await prisma.counselingSession.findFirstOrThrow({ where });
        await expect(createCounselingSession(request)).resolves.toMatchObject({
            success: true, replayed: true, session: { id: committed.id },
        });
        await expect(prisma.counselingSession.count({ where })).resolves.toBe(1);
        expect(revalidate.mock.calls).toEqual([[`/students/${studentId}`], [`/students/${studentId}`]]);
    });
});

function addDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
}
