import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import type { ParsedStudent } from "@/lib/utils/excel-parser";
import { prisma } from "@/lib/database/prisma";
import { removeOrArchiveSchoolClass } from "@/lib/services/school-class-removal";
import { createMockUsers, mockSession, setupAuthMocks } from "./helpers/auth-mock";
import {
    createTestAcademicYear,
    createTestSchool,
    createTestStudent,
    createTestTeacher,
    createTestUser,
} from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";
import { runContenders } from "./helpers/contention";
import { connectTestRedis, deleteTestKeys, type TestRedisClient } from "./helpers/test-redis";

/** Imports whose actor or classes change while they run, against real PostgreSQL and Redis. */
const connection = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/cache/redis", () => ({ getRedisClient: async () => connection.client }));
vi.mock("@/lib/services/import-term-policy", async (importOriginal) =>
    (await import("./helpers/import-term-policy-mock")).treatSelectedTermAsCurrent(importOriginal),
);
setupAuthMocks();
const { importStudents } = await import("@/lib/actions/student/mutations");

const users = createMockUsers("import-tx");
const teacherId = users.classTeacher.id;
const [A, B, C] = ["ม.1/1", "ม.1/2", "ม.1/3"];
const SCOPE_CHANGED = {
    success: false, status: "error",
    message: "สิทธิ์หรือห้องที่คุณดูแลมีการเปลี่ยนแปลง กรุณารีเฟรชหน้าแล้วลองใหม่",
};
let redis: TestRedisClient;
let schoolId: string;
let otherSchoolId: string;
let firstTerm: string;
let secondTerm: string;
let classIds: Record<string, string>;

const row = (studentId: string, className = A, overrides: Partial<ParsedStudent> = {}): ParsedStudent => ({
    studentId, nationalId: null, firstName: "นักเรียน", lastName: `ทดสอบ ${studentId}`,
    gender: "MALE", age: 13, class: className,
    scores: { q1: 2, q2: 2, q3: 2, q4: 1, q5: 1, q6: 0, q7: 0, q8: 0, q9: 0, q9a: false, q9b: false },
    ...overrides,
});
const run = (rows: ParsedStudent[], term = secondTerm) => importStudents(rows, term, 1);
const remove = (name: string) => removeOrArchiveSchoolClass(schoolId, classIds[name]);
const removedKind = async (name: string) => (await remove(name)).kind;

const written = async () => ({
    students: (await prisma.student.findMany({ where: { schoolId }, orderBy: { studentId: "asc" } }))
        .map((student) => `${student.studentId}@${student.class}`),
    screenings: await prisma.phqResult.count({ where: { student: { schoolId } } }),
    activities: await prisma.activityProgress.count({ where: { student: { schoolId } } }),
});
const NOTHING = { students: [], screenings: 0, activities: 0 };
const denominators = () => prisma.schoolClass.findMany({
    where: { schoolId }, orderBy: { name: "asc" },
    select: {
        name: true, expectedStudentCount: true,
        terms: { orderBy: { academicYearId: "asc" }, select: { academicYearId: true, expectedStudentCount: true } },
    },
});
async function importKeys(): Promise<string[]> {
    const keys: string[] = [];
    for await (const batch of redis.scanIterator({ MATCH: "idem:import-students:*" })) keys.push(...batch);
    return keys;
}

type Run = (callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: object) => Promise<unknown>;
/** Runs the import's next transaction attempt through a wrapper around the real client. */
function interceptAttempt(
    wrap: (transaction: Run, ...args: Parameters<Run>) => Promise<unknown>,
) {
    const transaction = prisma.$transaction.bind(prisma) as unknown as Run;
    return vi.spyOn(prisma, "$transaction").mockImplementationOnce(
        ((...args: Parameters<Run>) => wrap(transaction, ...args)) as never,
    );
}
/** Commits a change after the preflight, before the import's transaction. */
const changeBeforeTransaction = (change: () => Promise<unknown>) =>
    interceptAttempt(async (transaction, callback, options) => {
        await change();
        return transaction(callback, options);
    });

const updateTeacher = (data: Prisma.UserUpdateInput) => prisma.user.update({ where: { id: teacherId }, data });
const reassign = (advisoryClass: string) => updateTeacher({ teacher: { update: { advisoryClass } } });

beforeAll(async () => { redis = await connectTestRedis(); });
beforeEach(async () => {
    connection.client = redis;
    schoolId = (await createTestSchool()).id;
    otherSchoolId = (await createTestSchool()).id;
    await createTestUser(users.schoolAdmin, schoolId);
    await createTestUser(users.classTeacher, schoolId);
    await createTestTeacher(teacherId, { advisoryClass: A });
    firstTerm = (await createTestAcademicYear({ year: 2861, semester: 1 })).id;
    secondTerm = (await createTestAcademicYear({ year: 2861, semester: 2 })).id;
    classIds = {};
    for (const name of [C, A, B]) {
        const { id } = await prisma.schoolClass.create({ data: { schoolId, name, expectedStudentCount: 30 } });
        classIds[name] = id;
    }
    mockSession(users.schoolAdmin);
});
afterEach(async () => {
    vi.restoreAllMocks();
    await deleteTestKeys(redis, "idem:import-students:");
    await prisma.student.deleteMany({ where: { schoolId } });
    await prisma.schoolClass.deleteMany({ where: { schoolId } });
    await cleanupAll();
});
afterAll(() => { redis?.destroy(); });

describe("a class removed after the preflight", () => {
    it.each(["archived", "deleted"] as const)("rejects its rows when it was %s", async (kind) => {
        await prisma.academicYear.update({ where: { id: secondTerm }, data: { isCurrent: true } });
        if (kind === "archived") {
            // An earlier term's row is history, which a removal must keep.
            await prisma.schoolClassTerm.create({
                data: { schoolClassId: classIds[B], academicYearId: firstTerm, expectedStudentCount: 30 },
            });
        }
        let outcome = "";
        changeBeforeTransaction(async () => { outcome = await removedKind(B); });
        const result = await run([row("R-1", B)]);
        expect(outcome).toBe(kind);
        expect(result).toMatchObject({ success: false, status: "error", imported: 0, skipped: 1 });
        expect(result.failedStudents?.[0].reason).toContain(
            kind === "archived" ? "ถูกเก็บเข้าคลังแล้ว" : "ยังไม่มีห้องเรียนดังกล่าวในระบบ",
        );
        expect(await written()).toEqual(NOTHING);
        expect(await importKeys()).toEqual([]);
    });

    it("keeps the partial result for rows whose class is still active", async () => {
        changeBeforeTransaction(() => remove(B));
        const result = await run([row("M-1", A), row("M-2", B), row("M-3", A)]);
        expect(result).toMatchObject({ success: true, status: "partial", imported: 2, skipped: 1, phqCreated: 2 });
        expect(result.importedStudents?.map(({ studentId }) => studentId)).toEqual(["M-1", "M-3"]);
        expect(result.failedStudents?.map(({ studentId }) => studentId)).toEqual(["M-2"]);
        // Every screening of this risk level has three activities.
        expect(await written()).toEqual({ students: [`M-1@${A}`, `M-3@${A}`], screenings: 2, activities: 6 });
    });

    it("imports nothing into a class that has no row for the term", async () => {
        changeBeforeTransaction(() => prisma.schoolClassTerm.deleteMany({
            where: { schoolClassId: classIds[B], academicYearId: secondTerm },
        }));
        expect(await run([row("T-1", A), row("T-2", B)])).toEqual({
            success: false, status: "error", message: "ข้อมูลห้องเรียนมีการเปลี่ยนแปลง กรุณาลองใหม่อีกครั้ง",
        });
        expect(await written()).toEqual(NOTHING);
        expect(await importKeys()).toEqual([]);
    });
});

describe("an import and a class removal that overlap", () => {
    // The strength a removal takes. FOR UPDATE would already stop the import
    // while it provisions term rows, before its transaction.
    const lockClass = (name: string) => (tx: Prisma.TransactionClient) =>
        tx.$queryRaw`SELECT id FROM school_classes WHERE id = ${classIds[name]} FOR NO KEY UPDATE`;

    it("rejects the rows when the removal takes the class first", async () => {
        await prisma.academicYear.update({ where: { id: secondTerm }, data: { isCurrent: true } });
        const attempts = vi.spyOn(prisma, "$transaction");
        const [removal, result] = await runContenders<unknown>(
            lockClass(B), () => removedKind(B), () => run([row("L-1", B)]),
        );
        expect(removal).toBe("deleted");
        expect(result).toMatchObject({ success: false, imported: 0, skipped: 1 });
        // The blocker, the removal, and an import that had to start over.
        expect(attempts).toHaveBeenCalledTimes(4);
        expect(await written()).toEqual(NOTHING);
        expect(await prisma.schoolClass.count({ where: { id: classIds[B] } })).toBe(0);
    });

    it("blocks the removal when the import takes the class first", async () => {
        const [result, removal] = await runContenders<unknown>(
            lockClass(B), () => run([row("L-1", B)]), () => removedKind(B),
        );
        expect(result).toMatchObject({ success: true, imported: 1 });
        expect(removal).toBe("blocked");
        expect(await written()).toMatchObject({ students: [`L-1@${B}`], screenings: 1 });
        expect(await prisma.schoolClass.findUnique({ where: { id: classIds[B] } })).toMatchObject({ archivedAt: null });
    });

    it("locks classes in one order whatever the file's order", async () => {
        let free: unknown[] = [];
        const probe = async () => {
            // Both imports wait for the first class, so neither may hold a later one.
            free = await prisma.$queryRaw<unknown[]>`
                SELECT id FROM school_classes WHERE id IN (${classIds[B]}, ${classIds[C]}) FOR NO KEY UPDATE SKIP LOCKED
            `;
            return prisma.$queryRaw`SELECT id FROM school_classes WHERE id = ${classIds[A]} FOR NO KEY UPDATE`;
        };
        const [first, second] = await runContenders<unknown>(
            lockClass(A),
            () => run([row("O-1", A), row("O-2", B), row("O-3", C)]),
            () => run([row("P-3", C), row("P-2", B), row("P-1", A)]),
            probe,
        );
        expect(free).toHaveLength(2);
        expect(first).toMatchObject({ success: true, imported: 3 });
        expect(second).toMatchObject({ success: true, imported: 3 });
        expect(await written()).toMatchObject({ screenings: 6 });
    });
});

describe("an actor whose access changes after the preflight", () => {
    const changes: [string, () => Promise<unknown>][] = [
        ["moves to another class", () => reassign(B)],
        ["gets another role", () => updateTeacher({ role: "school_admin" })],
        ["moves to another school", () => updateTeacher({ school: { connect: { id: otherSchoolId } } })],
        ["is closed", () => updateTeacher({ deletedAt: new Date() })],
        ["is deleted", () => prisma.user.delete({ where: { id: teacherId } })],
        ["belongs to a disabled school",
            () => prisma.school.update({ where: { id: schoolId }, data: { disabledAt: new Date() } })],
    ];
    it.each(changes)("imports nothing when the account %s", async (_name, change) => {
        mockSession(users.classTeacher);
        changeBeforeTransaction(change);
        // Rows for both the old and the new class: neither scope may be used.
        expect(await run([row("S-1", A), row("S-2", B)])).toEqual(SCOPE_CHANGED);
        expect(await written()).toEqual(NOTHING);
        expect(await importKeys()).toEqual([]);
    });

    it("imports nothing for a demoted school admin", async () => {
        changeBeforeTransaction(() => prisma.user.update({
            where: { id: users.schoolAdmin.id }, data: { role: "class_teacher" },
        }));
        expect(await run([row("S-1")])).toEqual(SCOPE_CHANGED);
        expect(await written()).toEqual(NOTHING);
    });
});

describe("a transaction attempt that is retried", () => {
    /** Rolls the first attempt back after all of its writes, then commits a change. */
    const retryAfter = (change: () => Promise<unknown>) =>
        interceptAttempt(async (transaction, callback, options) => {
            await transaction(async (tx) => {
                await callback(tx);
                throw new Error("Synthetic rollback");
            }, options).catch(() => undefined);
            await change();
            throw new Prisma.PrismaClientKnownRequestError("Synthetic", { code: "P2034", clientVersion: "test" });
        });

    it("builds its result from the classes of the attempt that commits", async () => {
        const attempts = retryAfter(() => remove(B));
        const result = await run([row("Y-1", A), row("Y-2", B)]);
        expect(attempts).toHaveBeenCalledTimes(3);
        expect(result).toMatchObject({
            success: true, status: "partial", imported: 1, skipped: 1, createdStudents: 1, phqCreated: 1,
        });
        expect(result.importedStudents).toHaveLength(1);
        expect(result.failedStudents).toHaveLength(1);
        expect(await written()).toEqual({ students: [`Y-1@${A}`], screenings: 1, activities: 3 });

        // Only the committed screening may vouch for a replay.
        const [stored] = await prisma.phqResult.findMany({ where: { student: { schoolId } }, select: { id: true } });
        const record = JSON.parse((await redis.get((await importKeys())[0])) ?? "{}");
        expect(record.evidence).toEqual({
            version: 2, createdPhqResultIds: [stored.id], existingPhqResultIds: [],
        });
        expect(JSON.stringify(result)).not.toContain(stored.id);
    });

    it("checks the actor again", async () => {
        mockSession(users.classTeacher);
        retryAfter(() => reassign(B));
        expect(await run([row("Y-1", A)])).toEqual(SCOPE_CHANGED);
        expect(await written()).toEqual(NOTHING);
    });

    it("starts over when a student it updates changes after its snapshot", async () => {
        const student = await createTestStudent(schoolId, { studentId: "Z-1", class: A, firstName: "นักเรียน" });
        const profile = { lastName: "ทดสอบ Z-1", gender: "MALE", age: 13 } as const;
        await prisma.student.update({ where: { id: student.id }, data: profile });
        const [, result] = await runContenders<unknown>(
            (tx) => tx.$queryRaw`SELECT id FROM students WHERE id = ${student.id} FOR UPDATE`,
            () => prisma.student.update({ where: { id: student.id }, data: { lastName: "คนละคน" } }),
            () => run([row("Z-1", B)]),
        );
        expect(result).toMatchObject({ success: false, imported: 0, identityConflicts: 1 });
        expect(await written()).toEqual({ students: [`Z-1@${A}`], screenings: 0, activities: 0 });
    });
});

describe("import rules that stay the same", () => {
    it.each(["first", "second"])("accepts every identifier in the %s semester and keeps denominators", async (name) => {
        const term = name === "first" ? firstTerm : secondTerm;
        await run([row("K-0")], term);
        const before = await denominators();
        const rows = [
            row("K-1", A, { nationalId: "1101700203451" }),
            row("K-2", B, { nationalId: "g123456789012" }),
            row("00123", C),
        ];
        const result = await run(rows, term);
        expect(result.errors).toBeUndefined();
        expect(result).toMatchObject({ success: true, status: "success", imported: 3, createdStudents: 3 });
        expect(await prisma.student.findUnique({
            where: { studentId_schoolId: { studentId: "K-2", schoolId } }, select: { nationalId: true },
        })).toEqual({ nationalId: "G123456789012" });
        expect(await denominators()).toEqual(before);

        expect(await run([row("K-9", "ม.9/9")], term)).toMatchObject({ success: false, skipped: 1 });
        expect(await denominators()).toEqual(before);
    });

    it("lets a class teacher import only the advisory class", async () => {
        mockSession(users.classTeacher);
        expect(await run([row("V-1", A), row("V-2", B)])).toMatchObject({
            success: true, status: "partial", imported: 1, skipped: 1,
        });
        expect(await written()).toMatchObject({ students: [`V-1@${A}`], screenings: 1 });
    });
});
