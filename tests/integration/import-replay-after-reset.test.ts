import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ParsedStudent } from "@/lib/utils/excel-parser";
import { prisma } from "@/lib/database/prisma";
import { resetSystemPhqResult } from "@/lib/actions/system-admin/care-records";
import { createMockUsers, mockSession, setupAuthMocks } from "./helpers/auth-mock";
import {
    createTestAcademicYear,
    createTestSchool,
    createTestTeacher,
    createTestUser,
} from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";
import { connectTestRedis, deleteTestKeys, type TestRedisClient } from "./helpers/test-redis";

/** The public import, the real administrative reset, then the identical import. */
const connection = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/cache/redis", () => ({ getRedisClient: async () => connection.client }));
vi.mock("@/lib/services/import-term-policy", async (importOriginal) =>
    (await import("./helpers/import-term-policy-mock")).treatSelectedTermAsCurrent(importOriginal),
);
setupAuthMocks();
const { importStudents } = await import("@/lib/actions/student/mutations");

const users = createMockUsers("import-reset");
const PREFIX = "idem:import-students:";
const WAITING = "ไฟล์นี้กำลังนำเข้าอยู่ กรุณารอสักครู่แล้วลองใหม่";
let redis: TestRedisClient;
let schoolId: string;
let termId: string;

const row = (studentId: string, className = "ม.1/1"): ParsedStudent => ({
    studentId, nationalId: null, firstName: "นักเรียน", lastName: `ทดสอบ ${studentId}`,
    gender: "MALE", age: 13, class: className,
    scores: { q1: 2, q2: 2, q3: 2, q4: 1, q5: 1, q6: 0, q7: 0, q8: 0, q9: 0, q9a: false, q9b: false },
});
const rows = [row("R-1"), row("R-2"), row("R-3")];
const run = (students = rows, round = 1) => importStudents(students, termId, round);
const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));
const screenings = (round = 1) => prisma.phqResult.findMany({
    where: { student: { schoolId }, assessmentRound: round },
    orderBy: { student: { studentId: "asc" } },
    select: { id: true, updatedAt: true, student: { select: { id: true, studentId: true } } },
});
const activityCount = () => prisma.activityProgress.count({ where: { student: { schoolId } } });
async function reset(studentId: string, round = 1): Promise<void> {
    const target = (await screenings(round)).find(({ student }) => student.studentId === studentId);
    if (!target) throw new Error("Expected a screening to reset");
    const result = await resetSystemPhqResult(
        { id: target.id, expectedUpdatedAt: target.updatedAt, reason: "ให้ครูนำเข้าใหม่" },
        { id: users.systemAdmin.id, email: users.systemAdmin.email, name: users.systemAdmin.name, role: "system_admin" },
    );
    expect(result.success).toBe(true);
}
async function storedKeys(): Promise<string[]> {
    const keys: string[] = [];
    for await (const batch of redis.scanIterator({ MATCH: `${PREFIX}*` })) keys.push(...batch);
    return keys;
}
async function onlyKey(): Promise<string> {
    const keys = await storedKeys();
    expect(keys).toHaveLength(1);
    return keys[0];
}
const evidenceIds = async (): Promise<string[]> =>
    JSON.parse((await redis.get(await onlyKey())) ?? "{}").evidence.phqResultIds;

beforeAll(async () => { redis = await connectTestRedis(); });
beforeEach(async () => {
    connection.client = redis;
    schoolId = (await createTestSchool()).id;
    await createTestUser(users.systemAdmin);
    await createTestUser(users.schoolAdmin, schoolId);
    await createTestUser(users.classTeacher, schoolId);
    await createTestTeacher(users.classTeacher.id, { advisoryClass: "ม.1/1" });
    termId = (await createTestAcademicYear({ year: 2871 })).id;
    await prisma.schoolClass.createMany({
        data: ["ม.1/1", "ม.1/2"].map((name) => ({ schoolId, name, expectedStudentCount: 30 })),
    });
    mockSession(users.classTeacher);
});
afterEach(async () => {
    vi.restoreAllMocks();
    connection.client = redis;
    await deleteTestKeys(redis, PREFIX);
    await prisma.systemAdminEvent.deleteMany({ where: { actorUserId: users.systemAdmin.id } });
    await prisma.student.deleteMany({ where: { schoolId } });
    await prisma.schoolClass.deleteMany({ where: { schoolId } });
    await cleanupAll();
});
afterAll(() => { redis?.destroy(); });

describe("the same file after an administrative reset", () => {
    it("replays the first result while every screening still exists", async () => {
        const first = await run();
        const before = await screenings();
        const transactions = vi.spyOn(prisma, "$transaction");
        expect(await run()).toEqual(asJson(first));
        expect(transactions).not.toHaveBeenCalled();
        expect(await screenings()).toEqual(before);
    });

    it.each([1, 2])("recreates a round %i screening that was reset", async (round) => {
        if (round === 2) await run();
        const file = [row("R-1")];
        const first = await run(file, round);
        expect(first).toMatchObject({ success: true, imported: 1 });
        const [original] = await screenings(round);
        await reset("R-1", round);
        expect((await screenings(round)).map(({ student }) => student.studentId)).not.toContain("R-1");

        const second = await run(file, round);
        expect(second).toMatchObject({ success: true, imported: 1, createdStudents: 0, phqCreated: 1 });
        const [recreated] = await screenings(round);
        expect(recreated.student).toEqual(original.student);
        expect(recreated.id).not.toBe(original.id);
        expect(await prisma.activityProgress.count({ where: { phqResultId: recreated.id } }))
            .toBe(round === 1 ? 3 : 0);

        // The new result replays on its own evidence.
        expect(await run(file, round)).toEqual(asJson(second));
        expect(await screenings(round)).toHaveLength(1);
    });

    it("recreates only what a partial reset removed and reports what happened", async () => {
        await run();
        const before = await screenings();
        await reset("R-2");
        const second = await run();
        expect(second).toMatchObject({
            success: true, status: "partial", imported: 1, createdStudents: 0, duplicateRoundsSkipped: 2,
        });
        expect(second.importedStudents?.map(({ studentId }) => studentId)).toEqual(["R-2"]);
        const after = await screenings();
        expect(after).toHaveLength(3);
        expect([after[0], after[2]]).toEqual([before[0], before[2]]);
        expect(await activityCount()).toBe(9);
        expect(await evidenceIds()).toEqual([after[1].id]);
    });

    it("lets one of two simultaneous imports recreate the screenings", async () => {
        await run();
        for (const { studentId } of rows) await reset(studentId);
        const results = await Promise.all([run(), run()]);
        expect(results.some(({ success }) => success)).toBe(true);
        for (const result of results) {
            // The other one waited, or replayed the same committed result.
            if (result.success) expect(result).toMatchObject({ imported: 3 });
            else expect(result.message).toBe(WAITING);
        }
        expect(await screenings()).toHaveLength(3);
        expect(await activityCount()).toBe(9);
    });

    it("is not satisfied by a different screening that took the place of the old one", async () => {
        await run([row("R-1")]);
        const oldKey = await onlyKey();
        const oldRecord = (await redis.get(oldKey)) ?? "";
        await reset("R-1");
        const changed: ParsedStudent = { ...row("R-1"), scores: { ...row("R-1").scores, q1: 3 } };
        expect(await run([changed])).toMatchObject({ success: true, imported: 1 });
        const current = await screenings();

        // Same student, term, round and row count, but not what the old result reported.
        expect(await redis.get(oldKey)).toBe(oldRecord);
        expect(await run([row("R-1")])).toMatchObject({ success: false, imported: 0, duplicateRoundsSkipped: 1 });
        expect(await screenings()).toEqual(current);
    });
});

describe("which results are stored", () => {
    it("records only the committed screenings of a partial import", async () => {
        await run([row("R-1")]);
        await deleteTestKeys(redis, PREFIX);
        const file = [row("R-1"), row("R-2"), row("R-3", "ม.9/9")];
        const partial = await run(file);
        expect(partial).toMatchObject({ success: true, status: "partial", imported: 1, skipped: 1 });
        const created = (await screenings()).find(({ student }) => student.studentId === "R-2");
        expect(await evidenceIds()).toEqual([created?.id]);
        expect(await redis.get(await onlyKey())).not.toContain("scores");

        // R-1 belongs to an earlier import, so resetting it leaves this result valid.
        await reset("R-1");
        expect(await run(file)).toEqual(asJson(partial));
    });

    it("stores nothing when no row was imported", async () => {
        expect(await run([row("R-1", "ม.9/9")])).toMatchObject({ success: false, imported: 0 });
        expect(await storedKeys()).toEqual([]);
    });
});

describe("a stored result that may not be returned", () => {
    it("keeps it, and imports nothing, when the check cannot read the database", async () => {
        const first = await run();
        const key = await onlyKey();
        const before = await redis.get(key);
        await reset("R-1");
        vi.spyOn(prisma.phqResult, "findMany").mockRejectedValueOnce(new Error("Synthetic database outage"));
        expect(await run()).toEqual({
            success: false, status: "error", message: "ตรวจสอบผลการนำเข้าเดิมไม่สำเร็จ กรุณาลองใหม่อีกครั้ง",
        });
        expect(await redis.get(key)).toBe(before);
        expect(await screenings()).toHaveLength(2);
        vi.restoreAllMocks();
        expect(first.success).toBe(true);
        expect(await run()).toMatchObject({ success: true, imported: 1 });
    });

    it("does not disclose it when the teacher is reassigned during the check", async () => {
        await run();
        const before = await redis.get(await onlyKey());
        const find = prisma.phqResult.findMany.bind(prisma.phqResult);
        vi.spyOn(prisma.phqResult, "findMany").mockImplementationOnce((async (args: object) => {
            const found = await find(args);
            await prisma.teacher.update({
                where: { userId: users.classTeacher.id }, data: { advisoryClass: "ม.1/2" },
            });
            return found;
        }) as never);
        const denied = await run();
        expect(denied).toEqual({
            success: false, status: "error",
            message: "สิทธิ์หรือห้องที่คุณดูแลมีการเปลี่ยนแปลง กรุณารีเฟรชหน้าแล้วลองใหม่",
        });
        expect(await redis.get(await onlyKey())).toBe(before);
    });

    it("does not use it for a teacher whose class changed beforehand", async () => {
        await run();
        await prisma.teacher.update({
            where: { userId: users.classTeacher.id }, data: { advisoryClass: "ม.1/2" },
        });
        expect(await run()).toMatchObject({ success: false, imported: 0, skipped: 3 });
        expect(await screenings()).toHaveLength(3);
    });

    it("checks the rows again when a student has left the teacher's class", async () => {
        await run();
        const [{ student }] = await screenings();
        await prisma.student.update({ where: { id: student.id }, data: { class: "ม.1/2" } });
        const result = await run();
        expect(result).toMatchObject({ success: false, imported: 0 });
        expect(result.failedStudents?.map(({ studentId }) => studentId)).toContain("R-1");
        expect(await screenings()).toHaveLength(3);
    });
});
