import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ParsedStudent } from "@/lib/utils/excel-parser";

const mocks = vi.hoisted(() => ({
    requireAuth: vi.fn(),
    userFindUnique: vi.fn(),
    schoolClassFindMany: vi.fn(),
    transaction: vi.fn(),
    studentFindMany: vi.fn(),
    studentCreateMany: vi.fn(),
    studentUpdate: vi.fn(),
    phqResultFindMany: vi.fn(),
    phqResultCreateMany: vi.fn(),
    activityProgressCreateMany: vi.fn(),
    ensureSchoolClassTermsForAcademicYear: vi.fn(),
    startIdempotentOperation: vi.fn(),
    completeIdempotentOperation: vi.fn(),
    releaseIdempotentOperation: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/lib/database/prisma", () => ({
    prisma: {
        user: { findUnique: mocks.userFindUnique },
        schoolClass: { findMany: mocks.schoolClassFindMany },
        phqResult: { count: vi.fn() },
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
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock("@/lib/actions/analytics/cache", () => ({
    revalidateAnalyticsCache: vi.fn(),
}));

const { importStudents } = await import("@/lib/actions/student/mutations");

const importedRow: ParsedStudent = {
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

const existingStudent = {
    id: "student-db-1",
    schoolId: "school-1",
    studentId: "1001",
    nationalId: "9999999999999",
    firstName: "สมชาย",
    lastName: "ใจดี",
    gender: "FEMALE",
    age: 12,
    class: "ม.1/1",
    // IMPORT_STUDENT_SELECT always returns the PHQ history array.
    phqResults: [],
};

function mockTransaction(): void {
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
}

function expectIdentityConflict(result: Awaited<ReturnType<typeof importStudents>>): void {
    expect(result).toMatchObject({
        success: false,
        imported: 0,
        identityConflicts: 1,
    });
    expect(mocks.studentCreateMany).not.toHaveBeenCalled();
    expect(mocks.studentUpdate).not.toHaveBeenCalled();
    expect(mocks.phqResultCreateMany).not.toHaveBeenCalled();
}

describe("importStudents identity reconciliation", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.studentFindMany.mockReset();
        mocks.requireAuth.mockResolvedValue({
            user: { id: "user-1", role: "school_admin" },
        });
        mocks.userFindUnique.mockResolvedValue({ role: "school_admin", schoolId: "school-1", teacher: null });
        mocks.schoolClassFindMany.mockResolvedValue([{ id: "class-1", name: "ม.1/1", archivedAt: null, terms: [{ id: "term-1" }] }]);
        mocks.ensureSchoolClassTermsForAcademicYear.mockResolvedValue("ay-1");
        mocks.startIdempotentOperation.mockResolvedValue({ status: "started", claim: { key: "claimed", ownerToken: "owner" } });
        mocks.completeIdempotentOperation.mockResolvedValue(undefined);
        mocks.releaseIdempotentOperation.mockResolvedValue(undefined);
        mocks.phqResultFindMany.mockResolvedValue([]);
        mocks.studentCreateMany.mockResolvedValue([]);
        mocks.studentUpdate.mockResolvedValue(existingStudent);
        mocks.phqResultCreateMany.mockImplementation(async ({ data }: { data: object[] }) =>
            data.map((record, index) => ({ id: `phq-${index}`, ...record })),
        );
        mockTransaction();
    });

    it("rejects when only the student ID matches an existing student", async () => {
        mocks.studentFindMany
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([existingStudent]);

        const result = await importStudents([importedRow], "ay-input", 1);

        expectIdentityConflict(result);
    });

    it("rejects a prefix change when the student ID already exists", async () => {
        const numericOwner = {
            ...existingStudent,
            nationalId: "1234567890123",
        };
        mocks.studentFindMany
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([numericOwner]);

        const result = await importStudents(
            [{ ...importedRow, nationalId: "G123456789012" }],
            "ay-input",
            1,
        );

        expectIdentityConflict(result);
    });

    it("rejects when only the national ID matches an existing student", async () => {
        const nationalIdOwner = {
            ...existingStudent,
            studentId: "2002",
            nationalId: importedRow.nationalId,
        };
        mocks.studentFindMany
            .mockResolvedValueOnce([nationalIdOwner])
            .mockResolvedValueOnce([]);

        const result = await importStudents([importedRow], "ay-input", 1);

        expectIdentityConflict(result);
    });

    it("treats similar current G-Codes as an exact identity conflict", async () => {
        mocks.studentFindMany
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([{ ...existingStudent, nationalId: "G123456789013" }]);
        const result = await importStudents([{ ...importedRow, nationalId: "G123456789012" }], "ay-input", 1);

        expectIdentityConflict(result);
        expect(JSON.stringify(result)).not.toContain("G123456789012");
    });

    it("updates names and class when both identifiers match the same student", async () => {
        const matchingStudent = {
            ...existingStudent,
            nationalId: importedRow.nationalId,
            firstName: "ชื่อเดิม",
            lastName: "นามสกุลเดิม",
            class: "ม.1/2",
        };
        mocks.studentFindMany
            .mockResolvedValueOnce([matchingStudent])
            .mockResolvedValueOnce([matchingStudent]);

        const result = await importStudents([importedRow], "ay-input", 1);

        expect(result).toMatchObject({
            success: true,
            imported: 1,
            updatedStudents: 1,
            identityConflicts: 0,
        });
        expect(mocks.studentUpdate).toHaveBeenCalledWith({
            where: { id: matchingStudent.id },
            data: {
                age: importedRow.age,
                class: importedRow.class,
                firstName: importedRow.firstName,
                gender: importedRow.gender,
                lastName: importedRow.lastName,
            },
        });
        expect(mocks.phqResultCreateMany).toHaveBeenCalledOnce();
    });

    it("normalizes lowercase g before identity reconciliation and persistence", async () => {
        const matchingStudent = {
            ...existingStudent,
            nationalId: "G123456789012",
        };
        mocks.studentFindMany
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([]);
        mocks.studentCreateMany.mockResolvedValueOnce([matchingStudent]);

        const result = await importStudents(
            [{ ...importedRow, nationalId: "g123456789012" }],
            "ay-input",
            1,
        );

        expect(result).toMatchObject({ success: true, imported: 1 });
        expect(mocks.studentCreateMany).toHaveBeenCalledWith({
            data: [expect.objectContaining({ nationalId: "G123456789012" })],
            select: { id: true, studentId: true },
        });
    });

    it("accepts a G-Code and a conventional identifier for different students", async () => {
        const secondRow = {
            ...importedRow,
            studentId: "2002",
            nationalId: "G123456789012",
        };
        const createdStudents = [
            { ...existingStudent, id: "student-db-1", nationalId: importedRow.nationalId },
            {
                ...existingStudent,
                id: "student-db-2",
                studentId: secondRow.studentId,
                nationalId: secondRow.nationalId,
            },
        ];
        mocks.studentFindMany
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([]);
        mocks.studentCreateMany.mockResolvedValueOnce(createdStudents);

        const result = await importStudents(
            [importedRow, secondRow],
            "ay-input",
            1,
        );

        expect(result).toMatchObject({
            success: true,
            imported: 2,
            createdStudents: 2,
            identityConflicts: 0,
        });
        expect(mocks.studentCreateMany.mock.calls[0][0].data).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ nationalId: "1234567890123" }),
                expect.objectContaining({ nationalId: "G123456789012" }),
            ]),
        );
    });

    it("treats lowercase and uppercase G values as duplicates in the action", async () => {
        const duplicateRow = {
            ...importedRow,
            studentId: "2002",
            nationalId: "G123456789012",
        };
        const result = await importStudents(
            [
                { ...importedRow, nationalId: "g123456789012" },
                duplicateRow,
            ],
            "ay-input",
            1,
        );

        expect(result.errors).toEqual(
            expect.arrayContaining([
                expect.stringContaining("พบเลขบัตรประชาชนซ้ำในไฟล์นำเข้า"),
            ]),
        );
        expect(result).toMatchObject({ success: false, imported: 0 });
        expect(result.failedStudents).toHaveLength(2);
        expect(mocks.studentCreateMany).not.toHaveBeenCalled();
    });

    it.each(["A1234567890123", " - ", "G1234567890123", "G12", "G12345678901"])("rejects malformed nonblank IDs without exposing the identifier field", async (nationalId) => {
        const result = await importStudents(
            [{ ...importedRow, nationalId }],
            "ay-input",
            1,
        );

        expect(result).toMatchObject({ success: false, status: "error" });
        expect(JSON.stringify(result)).not.toContain(nationalId);
        expect(mocks.requireAuth).toHaveBeenCalledOnce();
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("masks identifier-shaped strings accidentally copied into import diagnostics", async () => {
        const id = "1103700000011";
        const result = await importStudents([{ ...importedRow, studentId: id, nationalId: "invalid" }], "ay-input");
        expect(result.errors).toEqual([expect.stringContaining("*********0011")]);
        expect(JSON.stringify(result)).not.toContain(id);
    });

    it.each(["studentId", "firstName", "lastName", "class"] as const)(
        "still requires %s on a row with a null national ID", async (field) => {
            await expect(importStudents([{ ...importedRow, nationalId: null, [field]: " " }], "ay-input"))
                .resolves.toMatchObject({ success: false, status: "error" });
            expect(mocks.transaction).not.toHaveBeenCalled();
        },
    );

    it.each(["gender", "age", "both"])("rejects missing %s before looking up student identity", async (field) => {
        const incomplete = { ...importedRow, nationalId: null };
        if (field !== "age") Reflect.deleteProperty(incomplete, "gender");
        if (field !== "gender") Reflect.deleteProperty(incomplete, "age");

        await expect(importStudents([incomplete], "ay-input")).resolves.toMatchObject({
            success: false, status: "error", message: expect.stringContaining("กรุณาตรวจเพศกำเนิดและอายุ"),
        });
        expect(mocks.userFindUnique).not.toHaveBeenCalled();
        expect(mocks.startIdempotentOperation).not.toHaveBeenCalled();
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it.each([
        { gender: null, age: null }, { gender: "" }, { gender: "OTHER" },
        { age: "13" }, { age: 13.5 }, { age: NaN }, { age: 0 }, { age: 101 },
    ])("rejects unsupported demographics %j on direct action calls", async (fields) => {
        const invalid = Object.assign({ ...importedRow, nationalId: null }, fields);
        await expect(importStudents([invalid], "ay-input")).resolves.toMatchObject({
            success: false, status: "error", message: expect.stringContaining("กรุณาตรวจเพศกำเนิดและอายุ"),
        });
        expect(mocks.transaction).not.toHaveBeenCalled();
        expect(mocks.studentUpdate).not.toHaveBeenCalled();
        expect(mocks.phqResultCreateMany).not.toHaveBeenCalled();
    });

    it("persists null for a student with a blank national ID", async () => {
        mocks.studentFindMany.mockResolvedValueOnce([]);
        mocks.studentCreateMany.mockResolvedValueOnce([{ ...existingStudent, nationalId: null }]);

        const result = await importStudents(
            [{ ...importedRow, nationalId: "   " }],
            "ay-input",
            1,
        );

        expect(result).toMatchObject({ success: true, imported: 1, createdStudents: 1 });
        expect(mocks.studentCreateMany).toHaveBeenCalledWith({
            data: [expect.objectContaining({ nationalId: null })],
            select: { id: true, studentId: true },
        });
    });

    it("rejects oversized input after authentication and before database work", async () => {
        const oversizedInput = Array.from(
            { length: 1_001 },
            (_, index) => ({
                ...importedRow,
                studentId: `student-${index}`,
            }),
        );

        const result = await importStudents(oversizedInput, "ay-input", 1);

        expect(result).toEqual({
            success: false,
            status: "error",
            message: "จำนวนข้อมูลนำเข้าไม่ถูกต้อง",
        });
        expect(mocks.requireAuth).toHaveBeenCalledOnce();
        expect(mocks.userFindUnique).not.toHaveBeenCalled();
        expect(mocks.startIdempotentOperation).not.toHaveBeenCalled();
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("rejects non-array input after authentication", async () => {
        const result = await importStudents(
            null as unknown as ParsedStudent[],
            "ay-input",
            1,
        );

        expect(result).toEqual({
            success: false,
            status: "error",
            message: "จำนวนข้อมูลนำเข้าไม่ถูกต้อง",
        });
        expect(mocks.requireAuth).toHaveBeenCalledOnce();
        expect(mocks.userFindUnique).not.toHaveBeenCalled();
    });
});
