import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import type { ParsedStudent } from "@/lib/utils/excel-parser";
import { prisma } from "@/lib/database/prisma";
import { createMockUsers, mockSession, setupAuthMocks } from "./helpers/auth-mock";
import {
    createTestAcademicYear,
    createTestSchool,
    createTestTeacher,
    createTestUser,
} from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";

/** An in-memory Redis, so the real idempotency helper runs against controlled outages. */
const redis = vi.hoisted(() => {
    const store = new Map<string, string>();
    const state = { mode: "up" as "up" | "down" | "failing" | "hanging" };
    const run = async <T>(command: () => T): Promise<T> => {
        if (state.mode === "failing") throw new Error("Synthetic Redis failure");
        if (state.mode === "hanging") return new Promise<T>(() => undefined);
        return command();
    };
    const client = {
        sendCommand: ([, key, value]: string[]) => run(() => {
            if (store.has(key)) return null;
            store.set(key, value);
            return "OK";
        }),
        get: (key: string) => run(() => store.get(key) ?? null),
        // Three arguments replace an unchanged value; one argument deletes it.
        // redis-claim-ownership.test.ts runs the real scripts.
        eval: (_script: string, { keys: [key], arguments: [expected, next] }: {
            keys: string[]; arguments: string[];
        }) => run(() => {
            if (store.get(key) !== expected) return 0;
            if (next === undefined) store.delete(key);
            else store.set(key, next);
            return 1;
        }),
        del: (key: string) => run(() => store.delete(key)),
        incr: () => run(() => 1),
        sMembers: () => run(() => [] as string[]),
    };
    return { store, state, client };
});
vi.mock("@/lib/cache/redis", () => ({
    getRedisClient: async () => (redis.state.mode === "down" ? null : redis.client),
}));
vi.mock("@/lib/services/import-term-policy", async (importOriginal) =>
    (await import("./helpers/import-term-policy-mock")).treatSelectedTermAsCurrent(importOriginal),
);
setupAuthMocks();

const { revalidatePath, updateTag } = await import("next/cache");
const { importStudents } = await import("@/lib/actions/student/mutations");

const users = createMockUsers("import-recovery");
const ALL_PATHS = ["/dashboard", "/students", "/analytics"];
let schoolId: string;
let termId: string;

const row = (studentId: string, overrides: Partial<ParsedStudent> = {}): ParsedStudent => ({
    studentId, nationalId: null, firstName: "นักเรียน", lastName: `ทดสอบ ${studentId}`,
    gender: "MALE", age: 13, class: "ม.1/1",
    scores: { q1: 2, q2: 2, q3: 2, q4: 1, q5: 1, q6: 0, q7: 0, q8: 0, q9: 0, q9a: false, q9b: false },
    ...overrides,
});
const run = (rows: ParsedStudent[]) => importStudents(rows, termId, 1);
const claim = (): { status: string; result?: unknown } | null => {
    const values = [...redis.store.values()];
    return values.length === 0 ? null : JSON.parse(values[0]);
};
const committed = async () => ({
    students: await prisma.student.count({ where: { schoolId } }),
    screenings: await prisma.phqResult.count({ where: { student: { schoolId } } }),
});
/** Import transactions only; provisioning class terms uses its own calls. */
function countWrites() {
    let writes = 0;
    const transaction = prisma.$transaction.bind(prisma);
    vi.spyOn(prisma, "$transaction").mockImplementation((async (
        callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object,
    ) => {
        if (typeof callback !== "function") return transaction(callback, options);
        const result = await transaction(callback, options);
        if (result && typeof result === "object" && "importedCount" in result) writes++;
        return result;
    }) as never);
    return () => writes;
}
const FULL = {
    success: true, status: "success", message: "นำเข้าสำเร็จทั้งหมด 2 คน",
    imported: 2, skipped: 0, createdStudents: 2, updatedStudents: 0, phqCreated: 2,
};

beforeEach(async () => {
    schoolId = (await createTestSchool()).id;
    await createTestUser(users.schoolAdmin, schoolId);
    await createTestUser(users.classTeacher, schoolId);
    await createTestTeacher(users.classTeacher.id, { advisoryClass: "ม.1/2" });
    termId = (await createTestAcademicYear({ year: 2831 })).id;
    await prisma.schoolClass.create({ data: { schoolId, name: "ม.1/1", expectedStudentCount: 30 } });
    mockSession(users.schoolAdmin);
});

afterEach(async () => {
    vi.restoreAllMocks();
    vi.mocked(revalidatePath).mockReset();
    vi.mocked(updateTag).mockReset();
    redis.store.clear();
    redis.state.mode = "up";
    await prisma.student.deleteMany({ where: { schoolId } });
    await prisma.schoolClass.deleteMany({ where: { schoolId } });
    await cleanupAll();
});

describe("a cache failure after the import committed", () => {
    const failures: [string, (target: string) => boolean][] = [
        ["the dashboard page", (target) => target === "/dashboard"],
        ["the students page", (target) => target === "/students"],
        ["the analytics page", (target) => target === "/analytics"],
        ["the students cache", (target) => target === "students"],
        ["the analytics cache", (target) => target === "analytics"],
        ["every cache", () => true],
    ];
    it.each(failures)("does not change the result for %s", async (_name, fails) => {
        const attempted: string[] = [];
        for (const invalidate of [revalidatePath, updateTag]) {
            vi.mocked(invalidate).mockImplementation((target: string) => {
                attempted.push(target);
                if (fails(target)) throw new Error("Synthetic cache outage");
            });
        }
        const writes = countWrites();
        const result = await run([row("A-1"), row("A-2")]);

        expect(result).toMatchObject(FULL);
        expect(result.importedStudents?.map(({ studentId }) => studentId)).toEqual(["A-1", "A-2"]);
        expect(await committed()).toEqual({ students: 2, screenings: 2 });
        expect(attempted).toEqual(expect.arrayContaining([
            ...ALL_PATHS, "students", "student-detail", `students:school:${schoolId}`,
            "analytics", "analytics-overview", `analytics:school:${schoolId}`,
        ]));
        expect(claim()).toMatchObject({ status: "completed", result: FULL });

        // The same file returns the original summary instead of duplicate errors.
        expect(await run([row("A-1"), row("A-2")])).toEqual(JSON.parse(JSON.stringify(result)));
        expect(writes()).toBe(1);
        expect(await committed()).toEqual({ students: 2, screenings: 2 });
    });

    it("keeps a partial result and its row summaries", async () => {
        await run([row("P-1")]);
        redis.store.clear();
        vi.mocked(updateTag).mockImplementation(() => { throw new Error("Synthetic cache outage"); });
        const rows = [row("P-1"), row("P-2"), row("P-3", { class: "ม.9/9" })];
        const result = await run(rows);
        expect(result).toMatchObject({
            success: true, status: "partial", imported: 1, skipped: 1,
            createdStudents: 1, duplicateRoundsSkipped: 1,
        });
        expect(result.importedStudents?.map(({ studentId }) => studentId)).toEqual(["P-2"]);
        expect(result.failedStudents?.map(({ studentId }) => studentId).sort()).toEqual(["P-1", "P-3"]);
        expect(await run(rows)).toEqual(JSON.parse(JSON.stringify(result)));
        expect(await committed()).toEqual({ students: 2, screenings: 2 });
    });
});

describe("Redis outages", () => {
    it("imports without replay protection when Redis is down beforehand", async () => {
        redis.state.mode = "down";
        expect(await run([row("D-1"), row("D-2")])).toMatchObject(FULL);
        // PostgreSQL still refuses a second screening for the same round.
        expect(await run([row("D-1"), row("D-2")])).toMatchObject({
            success: false, imported: 0, duplicateRoundsSkipped: 2,
        });
        expect(await committed()).toEqual({ students: 2, screenings: 2 });
    });

    it.each(["down", "failing", "hanging"] as const)(
        "returns the committed result when Redis is %s after the commit", async (mode) => {
            const transaction = prisma.$transaction.bind(prisma);
            vi.spyOn(prisma, "$transaction").mockImplementation((async (
                callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object,
            ) => {
                const result = await transaction(callback, options);
                if (result && typeof result === "object" && "importedCount" in result) redis.state.mode = mode;
                return result;
            }) as never);
            expect(await run([row("O-1"), row("O-2")])).toMatchObject(FULL);
            expect(await committed()).toEqual({ students: 2, screenings: 2 });
            // The claim is neither completed nor cleared, so an identical file waits for its expiry.
            expect(claim()).toEqual({ status: "processing", ownerToken: expect.any(String) });
            redis.state.mode = "up";
            expect(await run([row("O-1"), row("O-2")])).toMatchObject({
                success: false, message: "ไฟล์นี้กำลังนำเข้าอยู่ กรุณารอสักครู่แล้วลองใหม่",
            });
            redis.store.clear();
            expect(await run([row("O-1"), row("O-2")])).toMatchObject({ success: false, duplicateRoundsSkipped: 2 });
            expect(await committed()).toEqual({ students: 2, screenings: 2 });
        }, 20_000,
    );
});

describe("results that are not a committed success", () => {
    it("releases the claim when every row is rejected", async () => {
        expect(await run([row("R-1", { class: "ม.9/9" })])).toMatchObject({
            success: false, status: "error", imported: 0, skipped: 1,
        });
        expect(claim()).toBeNull();
        expect(await committed()).toEqual({ students: 0, screenings: 0 });
    });

    it("rejects invalid rows before claiming", async () => {
        expect((await run([row("")])).success).toBe(false);
        expect(claim()).toBeNull();
    });

    it("fails, writes nothing and releases the claim when the transaction rolls back", async () => {
        const transaction = prisma.$transaction.bind(prisma);
        vi.spyOn(prisma, "$transaction").mockImplementation((async (
            callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object,
        ) => {
            if (typeof callback !== "function") return transaction(callback, options);
            return transaction(async (tx) => {
                const result = await callback(tx);
                if (result && typeof result === "object" && "importedCount" in result) {
                    throw new Error("Synthetic failure before commit");
                }
                return result;
            }, options);
        }) as never);
        expect(await run([row("X-1")])).toEqual({
            success: false, status: "error", message: "เกิดข้อผิดพลาดในการนำเข้าข้อมูล",
        });
        expect(await committed()).toEqual({ students: 0, screenings: 0 });
        expect(claim()).toBeNull();
        expect(revalidatePath).not.toHaveBeenCalled();
        vi.restoreAllMocks();
        expect(await run([row("X-1")])).toMatchObject({ success: true, imported: 1 });
    });

    it("still limits a class teacher to the advisory class", async () => {
        await prisma.schoolClass.create({ data: { schoolId, name: "ม.1/2", expectedStudentCount: 30 } });
        mockSession(users.classTeacher);
        expect(await run([row("C-1")])).toMatchObject({ success: false, imported: 0, skipped: 1 });
        expect(await committed()).toEqual({ students: 0, screenings: 0 });
    });
});

it("runs one of two identical imports sent together", async () => {
    const rows = [row("S-1"), row("S-2")];
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const transaction = prisma.$transaction.bind(prisma);
    const spy = vi.spyOn(prisma, "$transaction").mockImplementation((async (
        callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object,
    ) => {
        if (typeof callback === "function") {
            started.resolve();
            await release.promise;
        }
        return transaction(callback, options);
    }) as never);
    const first = run(rows);
    await started.promise;
    const second = await run(rows);
    release.resolve();
    expect(second).toMatchObject({
        success: false, message: "ไฟล์นี้กำลังนำเข้าอยู่ กรุณารอสักครู่แล้วลองใหม่",
    });
    expect(await first).toMatchObject(FULL);
    spy.mockRestore();
    expect(await run(rows)).toMatchObject(FULL);
    expect(await committed()).toEqual({ students: 2, screenings: 2 });
});
