import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ParsedStudent } from "@/lib/utils/excel-parser";

const mocks = vi.hoisted(() => ({
    requireAuth: vi.fn(),
    userFindUnique: vi.fn(),
    schoolClassFindMany: vi.fn(),
    transaction: vi.fn(),
    ensureSchoolClassTermsForAcademicYear: vi.fn(),
    startIdempotentOperation: vi.fn(),
    completeIdempotentOperation: vi.fn(),
    releaseIdempotentOperation: vi.fn(),
    studentFindMany: vi.fn(),
    studentCreateMany: vi.fn(),
    studentUpdate: vi.fn(),
    phqResultFindMany: vi.fn(),
    phqResultCreateMany: vi.fn(),
    activityProgressCreateMany: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
    requireAuth: mocks.requireAuth,
}));

vi.mock("@/lib/database/prisma", () => ({
    prisma: {
        user: {
            findUnique: mocks.userFindUnique,
        },
        schoolClass: {
            findMany: mocks.schoolClassFindMany,
        },
        phqResult: {
            count: vi.fn(),
        },
        $transaction: mocks.transaction,
    },
}));

vi.mock("@/lib/services/school-class-term-service", () => ({
    ensureSchoolClassTermsForAcademicYear:
        mocks.ensureSchoolClassTermsForAcademicYear,
}));

// The selected term is treated as the current academic year in these suites.
vi.mock("@/lib/services/import-term-policy", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/services/import-term-policy")>()),
    checkImportTerm: vi.fn(async (id: string) => ({
        kind: "allowed" as const,
        term: { id, year: 2569, semester: 1 },
    })),
}));
vi.mock("@/lib/cache/redis-idempotency", () => ({
    startIdempotentOperation: mocks.startIdempotentOperation,
    completeIdempotentOperation: mocks.completeIdempotentOperation,
    releaseIdempotentOperation: mocks.releaseIdempotentOperation,
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
    updateTag: vi.fn(),
}));

vi.mock("@/lib/actions/analytics/cache", () => ({
    revalidateAnalyticsCache: vi.fn(),
}));

const { importStudents } = await import("@/lib/actions/student/mutations");

function createParsedStudent(): ParsedStudent {
    return {
        studentId: "1001",
        nationalId: "1234567890123",
        firstName: "สมชาย",
        lastName: "ใจดี",
        gender: "MALE",
        age: 13,
        class: "ม.1/1",
        scores: {
            q1: 0,
            q2: 0,
            q3: 0,
            q4: 0,
            q5: 0,
            q6: 0,
            q7: 0,
            q8: 0,
            q9: 0,
            q9a: false,
            q9b: false,
        },
    };
}

const CLAIM = { key: "claimed", ownerToken: "owner" };

describe("importStudents idempotency", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.requireAuth.mockResolvedValue({
            user: {
                id: "user-1",
                role: "school_admin",
            },
        });
        mocks.userFindUnique.mockResolvedValue({
            role: "school_admin",
            schoolId: "school-1",
            teacher: null,
        });
        mocks.ensureSchoolClassTermsForAcademicYear.mockResolvedValue("ay-1");
        mocks.startIdempotentOperation.mockResolvedValue({ status: "started", claim: CLAIM });
        mocks.completeIdempotentOperation.mockResolvedValue(undefined);
        mocks.releaseIdempotentOperation.mockResolvedValue(undefined);
    });

    it("rejects a non-current academic year before provisioning or claiming idempotency", async () => {
        const { checkImportTerm } = await import("@/lib/services/import-term-policy");
        vi.mocked(checkImportTerm).mockResolvedValueOnce({ kind: "not_current" });

        const result = await importStudents([createParsedStudent()], "ay-previous", 1);

        expect(result).toEqual({
            success: false,
            status: "error",
            message: "ปีการศึกษาที่เลือกไม่ใช่ปีการศึกษาปัจจุบัน กรุณารีเฟรชหน้าแล้วเลือกใหม่",
        });
        expect(mocks.ensureSchoolClassTermsForAcademicYear).not.toHaveBeenCalled();
        expect(mocks.startIdempotentOperation).not.toHaveBeenCalled();
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("returns a processing response when the same import is already running", async () => {
        mocks.startIdempotentOperation.mockResolvedValue({ status: "processing" });

        const result = await importStudents([createParsedStudent()], "ay-input", 1);

        expect(result).toEqual({
            success: false,
            status: "error",
            message: "ไฟล์นี้กำลังนำเข้าอยู่ กรุณารอสักครู่แล้วลองใหม่",
        });
        expect(mocks.schoolClassFindMany).not.toHaveBeenCalled();
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("uses the same idempotency key for lowercase and uppercase G", async () => {
        mocks.startIdempotentOperation.mockResolvedValue({ status: "processing" });
        const student = createParsedStudent();

        await importStudents(
            [{ ...student, nationalId: "g123456789012" }],
            "ay-input",
            1,
        );
        await importStudents(
            [{ ...student, nationalId: "G123456789012" }],
            "ay-input",
            1,
        );

        const firstKey = mocks.startIdempotentOperation.mock.calls[0]?.[0];
        const secondKey = mocks.startIdempotentOperation.mock.calls[1]?.[0];
        expect(mocks.startIdempotentOperation).toHaveBeenCalledTimes(2);
        expect(firstKey).toBe(secondKey);
    });

    it("uses the same idempotency key for explicit null, omitted and whitespace identifiers", async () => {
        mocks.startIdempotentOperation.mockResolvedValue({ status: "processing" });
        const student = { ...createParsedStudent(), nationalId: null };
        const omitted = { ...student };
        Reflect.deleteProperty(omitted, "nationalId");

        for (const row of [student, omitted, { ...student, nationalId: "  " }]) {
            await expect(importStudents([row], "ay-input", 1)).resolves.toMatchObject({
                message: "ไฟล์นี้กำลังนำเข้าอยู่ กรุณารอสักครู่แล้วลองใหม่",
            });
        }

        expect(mocks.startIdempotentOperation).toHaveBeenCalledTimes(3);
        expect(new Set(mocks.startIdempotentOperation.mock.calls.map(([key]) => key)).size).toBe(1);
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("trims student codes without equating zero-padded, plain-text and numeric cells", async () => {
        mocks.startIdempotentOperation.mockResolvedValue({ status: "processing" });
        const student = createParsedStudent();
        const rows = [
            { ...student, studentId: " 00123 " },
            { ...student, studentId: "00123" },
            { ...student, studentId: "123" },
            { ...student, studentId: "123", numericStudentId: true },
        ];
        for (const row of rows) await importStudents([row], "ay-input", 1);
        const keys = mocks.startIdempotentOperation.mock.calls.map(([key]) => key);
        expect(keys[0]).toBe(keys[1]);
        expect(new Set(keys)).toHaveProperty("size", 3);
    });

    it("returns a cached successful null-ID import without writing the assessment again", async () => {
        const cachedResult = {
            success: true,
            status: "success" as const,
            message: "นำเข้าสำเร็จทั้งหมด 1 คน",
            imported: 1,
            skipped: 0,
        };
        mocks.startIdempotentOperation.mockResolvedValue({
            status: "completed",
            result: cachedResult,
        });

        const result = await importStudents([{ ...createParsedStudent(), nationalId: null }], "ay-input", 1);

        expect(result).toEqual(cachedResult);
        expect(mocks.schoolClassFindMany).not.toHaveBeenCalled();
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("does not disclose a cached import after the actor's scope changed", async () => {
        mocks.startIdempotentOperation.mockResolvedValue({
            status: "completed",
            result: { success: true, status: "success", message: "นำเข้าสำเร็จทั้งหมด 1 คน" },
        });
        const actor = { role: "school_admin", schoolId: "school-1", teacher: null };
        for (const changed of [
            null,
            { ...actor, deletedAt: new Date() },
            { ...actor, role: "class_teacher" },
            { ...actor, schoolId: "school-2" },
            { ...actor, school: { disabledAt: new Date() } },
        ]) {
            mocks.userFindUnique.mockResolvedValueOnce(actor).mockResolvedValueOnce(changed);
            expect(await importStudents([createParsedStudent()], "ay-input", 1)).toEqual({
                success: false,
                status: "error",
                message: "สิทธิ์หรือห้องที่คุณดูแลมีการเปลี่ยนแปลง กรุณารีเฟรชหน้าแล้วลองใหม่",
            });
        }
        expect(mocks.transaction).not.toHaveBeenCalled();
        expect(mocks.releaseIdempotentOperation).not.toHaveBeenCalled();
    });

    it("imports nothing when a stored result could not be verified", async () => {
        mocks.startIdempotentOperation.mockResolvedValue({ status: "unverified" });

        const result = await importStudents([createParsedStudent()], "ay-input", 1);

        expect(result).toEqual({
            success: false,
            status: "error",
            message: "ตรวจสอบผลการนำเข้าเดิมไม่สำเร็จ กรุณาลองใหม่อีกครั้ง",
        });
        expect(mocks.transaction).not.toHaveBeenCalled();
        expect(mocks.releaseIdempotentOperation).not.toHaveBeenCalled();
    });

    it("replays only a stored success, so a stored failure is claimed again", async () => {
        mocks.startIdempotentOperation.mockResolvedValue({ status: "processing" });
        await importStudents([createParsedStudent()], "ay-input", 1);

        const [key, , isReplayable] = mocks.startIdempotentOperation.mock.calls[0];
        expect(key).toMatch(/^idem:import-students:user-1:school-1:ay-1:1:/);
        const stored = { success: true, status: "success", message: "นำเข้าสำเร็จทั้งหมด 1 คน" };
        expect(isReplayable(stored)).toBe(true);
        for (const unusable of [{ ...stored, success: false, status: "error" }, { success: true }, null, "text"]) {
            expect(isReplayable(unusable)).toBe(false);
        }
    });

    it("clears early validation results after starting idempotency", async () => {
        mocks.requireAuth.mockResolvedValue({
            user: {
                id: "user-1",
                role: "class_teacher",
            },
        });
        mocks.userFindUnique.mockResolvedValue({
            schoolId: "school-1",
            teacher: null,
        });
        mocks.schoolClassFindMany.mockResolvedValue([{ id: "class-1", name: "ม.1/1", archivedAt: null, terms: [{ id: "term-1" }] }]);

        const result = await importStudents([createParsedStudent()], "ay-input", 1);

        expect(result).toEqual({
            success: false,
            status: "error",
            message: "ไม่พบข้อมูลห้องที่คุณดูแล กรุณาตั้งค่าโปรไฟล์ก่อน",
        });
        expect(mocks.releaseIdempotentOperation).toHaveBeenCalledWith(CLAIM);
        expect(mocks.completeIdempotentOperation).not.toHaveBeenCalled();
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("clears duplicate PHQ import errors instead of caching them", async () => {
        mocks.schoolClassFindMany.mockResolvedValue([{ id: "class-1", name: "ม.1/1", archivedAt: null, terms: [{ id: "term-1" }] }]);
        mocks.transaction.mockResolvedValue({
            importedCount: 0,
            duplicateRoundErrors: [
                "สมชาย ใจดี (1001): มีข้อมูลการประเมินครั้งที่ 1 อยู่แล้ว",
            ],
            duplicateRoundFailures: [],
            importedStudents: [],
            createdStudentCount: 0,
            updatedStudentCount: 0,
            identityConflictErrors: [],
            identityConflictFailures: [],
            classAccessFailures: [],
            phqResultIds: [],
            eligibility: { eligibleRows: [], errors: [], failedStudents: [], skippedCount: 0 },
        });

        const result = await importStudents([createParsedStudent()], "ay-input", 1);

        expect(result.success).toBe(false);
        expect(result.errors).toContain(
            "สมชาย ใจดี (1001): มีข้อมูลการประเมินครั้งที่ 1 อยู่แล้ว",
        );
        expect(mocks.releaseIdempotentOperation).toHaveBeenCalledWith(CLAIM);
        expect(mocks.completeIdempotentOperation).not.toHaveBeenCalled();
    });

    it("does not update an existing student when the PHQ round is duplicated", async () => {
        const existingStudent = {
            id: "student-db-1",
            schoolId: "school-1",
            studentId: "1001",
            nationalId: "1234567890123",
            firstName: "สมชาย",
            lastName: "ใจดี",
            gender: "FEMALE",
            age: 12,
            class: "ม.1/1",
        };
        mocks.schoolClassFindMany.mockResolvedValue([{ id: "class-1", name: "ม.1/1", archivedAt: null, terms: [{ id: "term-1" }] }]);
        mocks.studentFindMany
            .mockResolvedValueOnce([existingStudent])
            .mockResolvedValueOnce([existingStudent])
            .mockResolvedValueOnce([existingStudent]);
        mocks.phqResultFindMany.mockResolvedValueOnce([
            { studentId: existingStudent.id },
        ]);
        mocks.transaction.mockImplementation(async (callback) =>
            callback({
                $queryRaw: vi.fn(async () => []),
                user: { findUnique: mocks.userFindUnique },
                schoolClass: { findMany: mocks.schoolClassFindMany },
                student: {
                    findMany: mocks.studentFindMany,
                    createManyAndReturn: mocks.studentCreateMany,
                    update: mocks.studentUpdate,
                },
                phqResult: {
                    findMany: mocks.phqResultFindMany,
                    createManyAndReturn: mocks.phqResultCreateMany,
                },
                activityProgress: {
                    createMany: mocks.activityProgressCreateMany,
                },
            }),
        );

        const result = await importStudents([createParsedStudent()], "ay-input", 1);

        expect(result.success).toBe(false);
        expect(result.errors).toContain(
            "สมชาย ใจดี (1001): มีข้อมูลการประเมินครั้งที่ 1 อยู่แล้ว",
        );
        expect(result).toMatchObject({
            createdStudents: 0,
            updatedStudents: 0,
            phqCreated: 0,
            duplicateRoundsSkipped: 1,
            identityConflicts: 0,
        });
        expect(mocks.studentCreateMany).not.toHaveBeenCalled();
        expect(mocks.studentUpdate).not.toHaveBeenCalled();
        expect(mocks.phqResultCreateMany).not.toHaveBeenCalled();
    });
});
