import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import type { ParsedStudent } from "@/lib/utils/excel-parser";
import { prisma } from "@/lib/database/prisma";
import { createMockUsers, mockSession, setupAuthMocks } from "./helpers/auth-mock";
import { createTestAcademicYear, createTestSchool, createTestUser } from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";
import { connectTestRedis, deleteTestKeys, type TestRedisClient } from "./helpers/test-redis";

/** Real imports against a real PostgreSQL and a real Redis. */
const connection = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/cache/redis", () => ({ getRedisClient: async () => connection.client }));
vi.mock("@/lib/services/import-term-policy", async (importOriginal) =>
    (await import("./helpers/import-term-policy-mock")).treatSelectedTermAsCurrent(importOriginal),
);
setupAuthMocks();
const { updateTag } = await import("next/cache");
const { importStudents } = await import("@/lib/actions/student/mutations");

const users = createMockUsers("import-claim");
const PREFIX = `idem:import-students:${users.schoolAdmin.id}:`;
const OTHER_CLAIM = JSON.stringify({ status: "processing", ownerToken: randomUUID() });
const OTHER_RESULT = JSON.stringify({
    status: "completed",
    result: { success: true, status: "success", message: "ผลของคำขออื่น", imported: 7 },
});
let app: TestRedisClient;
let control: TestRedisClient;
let schoolId: string;
let termId: string;

const row = (studentId: string, className = "ม.1/1"): ParsedStudent => ({
    studentId, nationalId: null, firstName: "นักเรียน", lastName: `ทดสอบ ${studentId}`,
    gender: "MALE", age: 13, class: className,
    scores: { q1: 2, q2: 2, q3: 2, q4: 1, q5: 1, q6: 0, q7: 0, q8: 0, q9: 0, q9a: false, q9b: false },
});
const rows = [row("C-1"), row("C-2")];
const run = (students = rows) => importStudents(students, termId, 1);
const SUCCESS = {
    success: true, status: "success", message: "นำเข้าสำเร็จทั้งหมด 2 คน",
    imported: 2, createdStudents: 2, phqCreated: 2,
};
const committed = async () => ({
    students: await prisma.student.count({ where: { schoolId } }),
    screenings: await prisma.phqResult.count({ where: { student: { schoolId } } }),
});
async function importKeys(): Promise<string[]> {
    const keys: string[] = [];
    for await (const batch of control.scanIterator({ MATCH: `${PREFIX}*` })) keys.push(...batch);
    return keys;
}
async function claimKey(): Promise<string> {
    const keys = await importKeys();
    expect(keys).toHaveLength(1);
    return keys[0];
}
const stored = async () => control.get(await claimKey());

/** Runs a step around the import's own transaction, which returns `importedCount`. */
function aroundImport(step: { afterCommit?: () => Promise<unknown>; beforeCommit?: () => Promise<unknown> }): void {
    const isImport = (value: unknown): boolean =>
        typeof value === "object" && value !== null && "importedCount" in value;
    const transaction = prisma.$transaction.bind(prisma);
    vi.spyOn(prisma, "$transaction").mockImplementation((async (
        callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object,
    ) => {
        if (typeof callback !== "function") return transaction(callback, options);
        const result = await transaction(async (tx) => {
            const inner = await callback(tx);
            if (isImport(inner)) await step.beforeCommit?.();
            return inner;
        }, options);
        if (isImport(result)) await step.afterCommit?.();
        return result;
    }) as never);
}
/** The key expired and another request now holds it. */
async function replaceWith(value: string): Promise<void> {
    const key = await claimKey();
    await control.del(key);
    await control.setEx(key, 900, value);
}

beforeAll(async () => {
    [app, control] = await Promise.all([connectTestRedis(), connectTestRedis()]);
});
beforeEach(async () => {
    connection.client = app;
    schoolId = (await createTestSchool()).id;
    await createTestUser(users.schoolAdmin, schoolId);
    termId = (await createTestAcademicYear({ year: 2851 })).id;
    await prisma.schoolClass.create({ data: { schoolId, name: "ม.1/1", expectedStudentCount: 30 } });
    mockSession(users.schoolAdmin);
});
afterEach(async () => {
    vi.restoreAllMocks();
    vi.mocked(updateTag).mockReset();
    await deleteTestKeys(control, PREFIX);
    await prisma.student.deleteMany({ where: { schoolId } });
    await prisma.schoolClass.deleteMany({ where: { schoolId } });
    await cleanupAll();
});
afterAll(() => {
    app?.destroy();
    control?.destroy();
});

it("stores and replays the committed result without exposing its owner", async () => {
    vi.mocked(updateTag).mockImplementation(() => { throw new Error("Synthetic cache outage"); });
    let processing: string | null = null;
    aroundImport({ beforeCommit: async () => { processing = await stored(); } });
    const result = await run();
    expect(result).toMatchObject(SUCCESS);
    const { ownerToken } = JSON.parse(processing ?? "{}") as { ownerToken: string };
    expect(ownerToken).toEqual(expect.any(String));
    expect(JSON.stringify(result)).not.toContain(ownerToken);
    const screenings = await prisma.phqResult.findMany({ where: { student: { schoolId } }, select: { id: true } });
    const record = JSON.parse((await stored()) ?? "{}") as { evidence: { createdPhqResultIds: string[] } };
    expect(record).toEqual({
        status: "completed",
        result: JSON.parse(JSON.stringify(result)),
        evidence: { version: 2, createdPhqResultIds: expect.any(Array), existingPhqResultIds: [] },
    });
    expect([...record.evidence.createdPhqResultIds].sort()).toEqual(screenings.map(({ id }) => id).sort());
    expect(JSON.stringify(result)).not.toContain(screenings[0].id);
    expect(await control.ttl(await claimKey())).toBeGreaterThan(1790);
    expect(await run()).toEqual(JSON.parse(JSON.stringify(result)));
    expect(await committed()).toEqual({ students: 2, screenings: 2 });
});

it("tells an identical request to wait and gives it no owner token", async () => {
    let second: unknown;
    aroundImport({ beforeCommit: async () => { second = await run(); } });
    expect(await run()).toMatchObject(SUCCESS);
    expect(second).toEqual({
        success: false, status: "error", message: "ไฟล์นี้กำลังนำเข้าอยู่ กรุณารอสักครู่แล้วลองใหม่",
    });
    expect(await committed()).toEqual({ students: 2, screenings: 2 });
});

describe("an import that lost its claim", () => {
    it.each([["a newer claim", OTHER_CLAIM], ["a newer result", OTHER_RESULT]])(
        "returns its committed result and leaves %s in place", async (_name, value) => {
            aroundImport({ afterCommit: () => replaceWith(value) });
            expect(await run()).toMatchObject(SUCCESS);
            expect(await stored()).toBe(value);
            expect(await control.ttl(await claimKey())).toBeLessThanOrEqual(900);
            expect(await committed()).toEqual({ students: 2, screenings: 2 });
        },
    );

    it("does not recreate an expired claim, and PostgreSQL still refuses a repeat", async () => {
        aroundImport({ afterCommit: async () => control.del(await claimKey()) });
        expect(await run()).toMatchObject(SUCCESS);
        expect(await importKeys()).toEqual([]);
        vi.restoreAllMocks();
        expect(await run()).toMatchObject({ success: false, imported: 0, duplicateRoundsSkipped: 2 });
        expect(await committed()).toEqual({ students: 2, screenings: 2 });
    });

    it("does not release a newer claim when every row is rejected", async () => {
        aroundImport({ afterCommit: () => replaceWith(OTHER_CLAIM) });
        expect(await run([row("R-1", "ม.9/9")])).toMatchObject({ success: false, imported: 0 });
        expect(await stored()).toBe(OTHER_CLAIM);
    });

    it("does not release a newer claim when its transaction rolls back", async () => {
        aroundImport({
            beforeCommit: async () => {
                await replaceWith(OTHER_CLAIM);
                throw new Error("Synthetic failure before commit");
            },
        });
        expect((await run()).success).toBe(false);
        expect(await stored()).toBe(OTHER_CLAIM);
        expect(await committed()).toEqual({ students: 0, screenings: 0 });
    });

    it("cannot change a newer claim when its command runs after the timeout", async () => {
        const gate = `${PREFIX}gate`;
        let blocked: Promise<unknown> = Promise.resolve();
        // Redis answers one connection in order, so BLPOP holds the finalization.
        aroundImport({ afterCommit: async () => { blocked = app.blPop(gate, 0); } });
        expect(await run()).toMatchObject(SUCCESS);
        await replaceWith(OTHER_CLAIM);
        const expiresAt = await control.expireTime(await claimKey());

        await control.lPush(gate, "open");
        await blocked;
        await app.ping();
        expect(await stored()).toBe(OTHER_CLAIM);
        expect(await control.expireTime(await claimKey())).toBe(expiresAt);
        expect(await committed()).toEqual({ students: 2, screenings: 2 });
    }, 20_000);
});

describe("records an import finds", () => {
    /** Learns the real key by importing nothing, then stores another value there. */
    async function store(value: string): Promise<void> {
        let key = "";
        aroundImport({
            beforeCommit: async () => {
                key = await claimKey();
                throw new Error("Synthetic failure before commit");
            },
        });
        await run();
        vi.restoreAllMocks();
        await control.set(key, value);
    }

    it("imports again over a result from an earlier release, which has no evidence", async () => {
        await store(OTHER_RESULT);
        expect(await run()).toMatchObject(SUCCESS);
        expect(await committed()).toEqual({ students: 2, screenings: 2 });
    });

    it("reports existing screenings instead of an earlier release's unverifiable success", async () => {
        const { result } = JSON.parse(OTHER_RESULT) as { result: object };
        await run();
        await control.set(await claimKey(), JSON.stringify({ status: "completed", result }));
        expect(await run()).toMatchObject({ success: false, imported: 0, duplicateRoundsSkipped: 2 });
        expect(await importKeys()).toEqual([]);
        expect(await committed()).toEqual({ students: 2, screenings: 2 });
    });

    it("waits for a claim from an earlier release, which has no owner", async () => {
        const legacy = JSON.stringify({ status: "processing" });
        await store(legacy);
        expect(await run()).toMatchObject({
            success: false, message: "ไฟล์นี้กำลังนำเข้าอยู่ กรุณารอสักครู่แล้วลองใหม่",
        });
        expect(await stored()).toBe(legacy);
        expect(await committed()).toEqual({ students: 0, screenings: 0 });
    });

    it.each([
        "{not json",
        '{"status":"completed","result":{"success":false,"status":"error","message":"เดิม"}}',
        '{"status":"completed","result":{"success":true}}',
    ])("imports once, with a tracked claim, over the unusable record %s", async (value) => {
        await store(value);
        const results = await Promise.all([run(), run(), run()]);
        const first = results.find(({ success }) => success);
        expect(first).toMatchObject(SUCCESS);
        // Others either waited or replayed the same stored result.
        for (const result of results.filter(({ success }) => success)) {
            expect(result).toEqual(JSON.parse(JSON.stringify(first)));
        }
        expect(JSON.parse((await stored()) ?? "{}")).toMatchObject({ status: "completed", result: SUCCESS });
        expect(await committed()).toEqual({ students: 2, screenings: 2 });
    });
});
