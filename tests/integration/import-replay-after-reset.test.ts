import { Prisma } from "@prisma/client";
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
interface StoredRecord {
    status: string;
    result: { imported: number };
    evidence?: unknown;
}
const storedRecord = async (): Promise<StoredRecord> => JSON.parse((await redis.get(await onlyKey())) ?? "{}");
/** Which screening each student has now, by student code. */
const screeningIds = async (round = 1): Promise<Record<string, string>> =>
    Object.fromEntries((await screenings(round)).map(({ id, student }) => [student.studentId, id]));
const importedCodes = (result: { importedStudents?: { studentId: string }[] }) =>
    result.importedStudents?.map(({ studentId }) => studentId);
const evidenceOf = (created: string[], existing: string[]) =>
    ({ version: 2, createdPhqResultIds: created, existingPhqResultIds: existing });
/** R-1 is screened by an earlier import whose own stored result is out of the way. */
async function screenBeforehand(round = 1, students = [row("R-1")]): Promise<void> {
    if (round === 2) await run(rows, 1);
    expect(await run(students, round)).toMatchObject({ success: true });
    await deleteTestKeys(redis, PREFIX);
}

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
        expect((await storedRecord()).evidence).toEqual(evidenceOf([after[1].id], [after[0].id, after[2].id]));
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
    it("tracks the screening that made it skip a row, and imports that row after a reset", async () => {
        await screenBeforehand();
        const file = [row("R-1"), row("R-2"), row("R-3", "ม.9/9")];
        const first = await run(file);
        expect(first).toMatchObject({ success: true, status: "partial", imported: 1, skipped: 1 });
        expect(importedCodes(first)).toEqual(["R-2"]);
        const before = await screeningIds();
        expect((await storedRecord()).evidence).toEqual(evidenceOf([before["R-2"]], [before["R-1"]]));
        expect(await redis.get(await onlyKey())).not.toContain("scores");
        expect(JSON.stringify(first)).not.toContain(before["R-1"]);

        await reset("R-1");
        const second = await run(file);
        expect(second).toMatchObject({ success: true, status: "partial", imported: 1, skipped: 1 });
        expect(importedCodes(second)).toEqual(["R-1"]);
        expect(second.failedStudents?.find(({ studentId }) => studentId === "R-3")?.reason)
            .toBe("ยังไม่มีห้องเรียนดังกล่าวในระบบ");
        const after = await screeningIds();
        expect(after).toEqual({ "R-1": expect.any(String), "R-2": before["R-2"] });
        expect(after["R-1"]).not.toBe(before["R-1"]);
        expect(await activityCount()).toBe(6);
        expect((await storedRecord()).evidence).toEqual(evidenceOf([after["R-1"]], [after["R-2"]]));
    });

    it("stores nothing when no row was imported", async () => {
        expect(await run([row("R-1", "ม.9/9")])).toMatchObject({ success: false, imported: 0 });
        expect(await storedKeys()).toEqual([]);
    });
});

describe.each([1, 2])("a round %i row skipped because its screening already exists", (round) => {
    it("replays the partial result while nothing was reset", async () => {
        await screenBeforehand(round);
        const first = await run(rows, round);
        expect(first).toMatchObject({ status: "partial", imported: 2, duplicateRoundsSkipped: 1 });
        const before = [await screenings(round), await activityCount(), await storedRecord()];
        const transactions = vi.spyOn(prisma, "$transaction");
        expect(await run(rows, round)).toEqual(asJson(first));
        expect(transactions).not.toHaveBeenCalled();
        expect([await screenings(round), await activityCount(), await storedRecord()]).toEqual(before);
    });

    it("recreates whichever screening each reset removes", async () => {
        await screenBeforehand(round);
        expect(importedCodes(await run(rows, round))).toEqual(["R-2", "R-3"]);
        const key = await onlyKey();
        let current = await screeningIds(round);
        expect((await storedRecord()).evidence)
            .toEqual(evidenceOf([current["R-2"], current["R-3"]], [current["R-1"]]));

        let latest: unknown;
        for (const code of ["R-1", "R-2", "R-3"]) {
            const others = ["R-1", "R-2", "R-3"].filter((other) => other !== code);
            await reset(code, round);
            latest = await run(rows, round);
            expect(latest).toMatchObject({
                success: true, status: "partial", imported: 1, createdStudents: 0, duplicateRoundsSkipped: 2,
                importedStudents: [{ studentId: code }],
            });
            const next = await screeningIds(round);
            expect(next).toEqual({ ...current, [code]: expect.any(String) });
            expect(next[code]).not.toBe(current[code]);
            // Only current IDs: nothing is carried over from the result it replaced.
            expect((await storedRecord()).evidence)
                .toEqual(evidenceOf([next[code]], others.map((other) => next[other])));
            expect(await onlyKey()).toBe(key);
            expect(await prisma.student.count({ where: { schoolId } })).toBe(3);
            // Only round 1 screenings have activities, three for this risk level.
            expect(await activityCount()).toBe(9);
            current = next;
        }
        expect(await run(rows, round)).toEqual(asJson(latest));
        expect(await screeningIds(round)).toEqual(current);
    });
});

describe("what a skipped row leaves behind", () => {
    it("is not satisfied by a replacement of the screening that caused the skip", async () => {
        await screenBeforehand();
        await run();
        const key = await onlyKey();
        const oldRecord = await redis.get(key);
        await reset("R-1");
        const changed: ParsedStudent = { ...row("R-1"), scores: { ...row("R-1").scores, q1: 3 } };
        expect(await run([changed])).toMatchObject({ success: true, imported: 1 });
        const current = await screenings();
        expect(await redis.get(key)).toBe(oldRecord);
        expect(await run()).toMatchObject({ success: false, imported: 0, duplicateRoundsSkipped: 3 });
        expect(await screenings()).toEqual(current);
    });

    it("records no dependency for rows rejected for another reason", async () => {
        const named = (student: ParsedStudent, firstName: string, lastName: string) => ({ ...student, firstName, lastName });
        mockSession(users.schoolAdmin);
        // R-5 and R-6 have screenings, but identity and class access reject them.
        await screenBeforehand(1, [row("R-1"), row("R-5"), row("R-6", "ม.1/2")]);
        mockSession(users.classTeacher);
        const result = await run([
            row("R-1"), row("R-2"), row("R-3", "ม.9/9"), row("R-4", "ม.1/2"),
            named(row("R-5"), "คนอื่น", "ต่างกัน"), row("R-6"), row("R-7"), row("R-7"),
        ]);
        expect(result).toMatchObject({
            status: "partial", imported: 1, skipped: 3, duplicateRoundsSkipped: 1, identityConflicts: 1,
        });
        expect(importedCodes(result)).toEqual(["R-2"]);
        expect(result.errors).toHaveLength(4);
        const ids = await screeningIds();
        expect((await storedRecord()).evidence).toEqual(evidenceOf([ids["R-2"]], [ids["R-1"]]));
    });

    it("does not mistake a missing round 1 for an existing round 2", async () => {
        await run([row("R-1"), row("R-2")]);
        await run([row("R-1")], 2);
        await deleteTestKeys(redis, PREFIX);
        // Both rejections share one public counter.
        expect(await run(rows, 2)).toMatchObject({ imported: 1, duplicateRoundsSkipped: 2 });
        const ids = await screeningIds(2);
        expect((await storedRecord()).evidence).toEqual(evidenceOf([ids["R-2"]], [ids["R-1"]]));
    });

    it("lets one of two overlapping imports recreate it and makes the other wait", async () => {
        await screenBeforehand();
        await run();
        const before = await screeningIds();
        await reset("R-1");
        const transaction = prisma.$transaction.bind(prisma);
        let second: unknown;
        vi.spyOn(prisma, "$transaction").mockImplementationOnce((async (
            ...args: Parameters<typeof transaction>
        ) => {
            second = await run();
            return transaction(...args);
        }) as never);
        expect(await run()).toMatchObject({ success: true, imported: 1, duplicateRoundsSkipped: 2 });
        expect(second).toEqual({ success: false, status: "error", message: WAITING });
        expect(await screeningIds()).toEqual({ ...before, "R-1": expect.any(String) });
        expect(await activityCount()).toBe(9);
    });

    it("rebuilds the evidence when the transaction is retried", async () => {
        await screenBeforehand();
        const transaction = prisma.$transaction.bind(prisma) as unknown as (
            callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object,
        ) => Promise<unknown>;
        let rolledBack: string[] = [];
        vi.spyOn(prisma, "$transaction").mockImplementationOnce((async (
            ...[callback, options]: Parameters<typeof transaction>
        ) => {
            await transaction(async (tx) => {
                await callback(tx);
                const created = await tx.phqResult.findMany({ where: { student: { schoolId } }, select: { id: true } });
                rolledBack = created.map(({ id }) => id);
                throw new Error("Synthetic rollback");
            }, options).catch(() => undefined);
            // R-1 loses its screening and R-3 gains one before the next attempt.
            await reset("R-1");
            await run([row("R-3")]);
            throw new Prisma.PrismaClientKnownRequestError("Synthetic", { code: "P2034", clientVersion: "test" });
        }) as never);
        const result = await run();
        expect(result).toMatchObject({ imported: 2, duplicateRoundsSkipped: 1 });
        expect(importedCodes(result)).toEqual(["R-1", "R-2"]);
        const ids = await screeningIds();
        const records = await Promise.all((await storedKeys()).map(async (key): Promise<StoredRecord> =>
            JSON.parse((await redis.get(key)) ?? "{}")));
        const record = records.find((stored) => stored.result.imported === 2);
        expect(record?.evidence).toEqual(evidenceOf([ids["R-1"], ids["R-2"]], [ids["R-3"]]));
        expect(rolledBack).toHaveLength(3);
        for (const id of rolledBack) expect(JSON.stringify(record)).not.toContain(id);
    });
});

describe("evidence that cannot vouch for a partial result", () => {
    const unusable: [string, (ids: Record<string, string>) => unknown][] = [
        ["is missing", () => undefined],
        ["is version 1, which lists only created screenings",
            (ids) => ({ version: 1, phqResultIds: [ids["R-2"], ids["R-3"]] })],
        ["has an unsupported version", (ids) => ({ ...evidenceOf([ids["R-2"], ids["R-3"]], []), version: 3 })],
        ["is not an object", () => "text"],
        ["is null", () => null],
        ["has no list of existing screenings", (ids) => ({ version: 2, createdPhqResultIds: [ids["R-2"]] })],
        ["has no list of created screenings", (ids) => ({ version: 2, existingPhqResultIds: [ids["R-2"]] })],
        ["has a list that is not an array",
            (ids) => ({ ...evidenceOf([ids["R-2"]], []), existingPhqResultIds: ids["R-1"] })],
        ["has an ID that is not text",
            (ids) => ({ ...evidenceOf([ids["R-2"]], []), existingPhqResultIds: [1] })],
        ["lists no created screening", (ids) => evidenceOf([], [ids["R-2"]])],
    ];
    it.each(unusable)("imports again when it %s", async (_name, evidence) => {
        await screenBeforehand();
        await run();
        const before = await screeningIds();
        const { status, result } = await storedRecord();
        await redis.set(await onlyKey(), JSON.stringify({ status, result, evidence: evidence(before) }));
        await reset("R-1");
        expect(await run()).toMatchObject({
            success: true, imported: 1, duplicateRoundsSkipped: 2, importedStudents: [{ studentId: "R-1" }],
        });
        const after = await screeningIds();
        expect(after).toEqual({ ...before, "R-1": expect.any(String) });
        expect((await storedRecord()).evidence)
            .toEqual(evidenceOf([after["R-1"]], [after["R-2"], after["R-3"]]));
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
