import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { withTimeout } from "@/lib/utils/with-timeout";
import {
    connectTestRedis,
    deleteTestKeys,
    getTestRedisUrl,
    type TestRedisClient,
} from "./helpers/test-redis";

const connection = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/cache/redis", () => ({ getRedisClient: async () => connection.client }));

const { completeIdempotentOperation, releaseIdempotentOperation, startIdempotentOperation } =
    await import("@/lib/cache/redis-idempotency");
type Claim = Parameters<typeof releaseIdempotentOperation>[0];

const PREFIX = `test:idempotency:${randomUUID()}:`;
const TTL = 1800;
const RESULT = { success: true, message: "นำเข้าสำเร็จ \"1\" คน" };
const isResult = (value: unknown): value is typeof RESULT =>
    typeof value === "object" && value !== null && (value as { success?: unknown }).success === true;
const completedRecord = JSON.stringify({ status: "completed", result: RESULT });

/** The application's connection, and a second one that observes and interferes. */
let app: TestRedisClient;
let control: TestRedisClient;
let key: string;

const start = (target = key) => startIdempotentOperation(target, TTL, isResult);
async function own(target = key): Promise<Claim> {
    const started = await start(target);
    if (started.status !== "started") throw new Error(`Expected a claim, got ${started.status}`);
    return started.claim;
}
/** The key expired or was evicted, and another operation claimed it. */
async function replaceClaim(): Promise<Claim> {
    await control.del(key);
    return own();
}
async function snapshot() {
    return { value: await control.get(key), expiresAt: await control.expireTime(key) };
}

beforeAll(async () => {
    [app, control] = await Promise.all([connectTestRedis(), connectTestRedis()]);
});
beforeEach(() => {
    connection.client = app;
    key = `${PREFIX}${randomUUID()}`;
});
afterEach(async () => { await deleteTestKeys(control, PREFIX); });
afterAll(() => {
    app?.destroy();
    control?.destroy();
});

describe("test Redis guard", () => {
    it.each([
        undefined, "", "not a url", "redis://:secret@127.0.0.1:6379", "redis://127.0.0.1:15000",
        "redis://:secret@redis.example.test:15000", "redis://:secret@localhost:15000",
    ])("refuses %s", (TEST_REDIS_URL) => {
        expect(() => getTestRedisUrl({ TEST_REDIS_URL })).toThrow();
    });
});

describe("one owner per claim", () => {
    it("gives one of many simultaneous callers a token and hides it from the others", async () => {
        const results = await Promise.all(Array.from({ length: 20 }, () => start()));
        const owners = results.filter((result) => result.status === "started");
        expect(owners).toHaveLength(1);
        expect(owners[0].claim.ownerToken).toMatch(/^[0-9a-f-]{36}$/);
        expect(results.filter((result) => result.status === "processing")).toHaveLength(19);
        expect(results.filter((result) => result.status !== "started"))
            .toEqual(Array(19).fill({ status: "processing" }));
        expect(await control.ttl(key)).toBeGreaterThan(TTL - 10);
    });

    it("stores the exact result with a fresh TTL, and replays it", async () => {
        const claim = await own();
        await control.expire(key, 60);
        expect(await completeIdempotentOperation(claim, TTL, RESULT)).toBe("applied");
        expect(await control.get(key)).toBe(completedRecord);
        const ttl = await control.ttl(key);
        expect(ttl).toBeGreaterThan(TTL - 10);
        expect(ttl).toBeLessThanOrEqual(TTL);
        expect(await start()).toEqual({ status: "completed", result: RESULT });
    });

    it("releases its own claim, and the next owner gets another token", async () => {
        const first = await own();
        expect(await releaseIdempotentOperation(first)).toBe("applied");
        expect(await control.exists(key)).toBe(0);
        expect((await own()).ownerToken).not.toBe(first.ownerToken);
    });

    it("lets a claim expire by itself", async () => {
        const first = await own();
        await control.pExpire(key, 1);
        await vi.waitFor(async () => expect(await control.exists(key)).toBe(0));
        expect(await completeIdempotentOperation(first, TTL, RESULT)).toBe("lost");
        expect(await releaseIdempotentOperation(first)).toBe("lost");
        expect(await control.exists(key)).toBe(0);
    });
});

describe("an owner that lost its claim", () => {
    const settle: [string, (claim: Claim) => Promise<string>][] = [
        ["completion", (claim) => completeIdempotentOperation(claim, 60, { success: true, message: "เก่า" })],
        ["release", (claim) => releaseIdempotentOperation(claim)],
    ];

    it.each(settle)("cannot use %s against a replacement claim", async (_name, act) => {
        const stale = await own();
        const current = await replaceClaim();
        await control.expire(key, 900);
        const before = await snapshot();
        expect(await Promise.all(Array.from({ length: 10 }, () => act(stale)))).toEqual(Array(10).fill("lost"));
        // Neither the value nor its expiry moved, and the real owner still can finish.
        expect(await snapshot()).toEqual(before);
        expect(await completeIdempotentOperation(current, TTL, RESULT)).toBe("applied");
    });

    it.each(settle)("cannot use %s against a completed result", async (_name, act) => {
        const stale = await own();
        const current = await replaceClaim();
        await completeIdempotentOperation(current, TTL, RESULT);
        const before = await snapshot();
        expect(await act(stale)).toBe("lost");
        expect(await act(current)).toBe("lost");
        expect(await snapshot()).toEqual(before);
        expect(before.value).toBe(completedRecord);
    });

    it.each(settle)("cannot use %s when it executes after the caller timed out", async (_name, act) => {
        const stale = await own();
        // Redis runs one connection's commands in order, so BLPOP holds back
        // whatever the application sends next until the gate opens.
        const gate = `${key}:gate`;
        const blocked = app.blPop(gate, 0);
        const late = act(stale);
        await expect(withTimeout(late, 50, "caller gave up")).rejects.toThrow("caller gave up");

        await control.del(key);
        connection.client = control;
        const current = await own();
        const before = await snapshot();
        await control.lPush(gate, "open");
        await blocked;
        expect(await late).toBe("lost");
        expect(await snapshot()).toEqual(before);
        expect(await releaseIdempotentOperation(current)).toBe("applied");
    });
});

describe("records written by earlier releases", () => {
    it("replays a completed result", async () => {
        await control.setEx(key, 600, completedRecord);
        const before = await snapshot();
        expect(await start()).toEqual({ status: "completed", result: RESULT });
        expect(await snapshot()).toEqual(before);
    });

    it("respects a claim without an owner until it expires", async () => {
        await control.setEx(key, 600, JSON.stringify({ status: "processing" }));
        const before = await snapshot();
        expect(await start()).toEqual({ status: "processing" });
        const guess = { key, ownerToken: "" };
        expect(await completeIdempotentOperation(guess, TTL, RESULT)).toBe("lost");
        expect(await releaseIdempotentOperation(guess)).toBe("lost");
        expect(await snapshot()).toEqual(before);
    });
});

describe("unusable records", () => {
    const unusable = [
        "{not json", "null", "[]", '"text"', '{"status":"unknown"}', '{"status":"completed"}',
        '{"status":"completed","result":{"success":false}}',
    ];

    it.each(unusable)("exchanges %s for one tracked claim", async (value) => {
        // Without an expiry it would otherwise block this import forever.
        await control.set(key, value);
        const results = await Promise.all(Array.from({ length: 10 }, () => start()));
        const owners = results.filter((result) => result.status === "started");
        expect(owners).toHaveLength(1);
        expect(await control.ttl(key)).toBeGreaterThan(0);
        expect(await completeIdempotentOperation(owners[0].claim, TTL, RESULT)).toBe("applied");
    });

    /** Changes the record after it was read, before the repair runs. */
    function changeBeforeRepair(change: () => Promise<unknown>, times = 1): void {
        const read = app.get.bind(app);
        const spy = vi.spyOn(app, "get");
        for (let index = 0; index < times; index++) {
            spy.mockImplementationOnce((async (target: string) => {
                const value = await read(target);
                await change();
                return value;
            }) as never);
        }
    }
    afterEach(() => { vi.restoreAllMocks(); });

    it("respects a claim that replaced the record meanwhile", async () => {
        await control.set(key, "{not json");
        const other = JSON.stringify({ status: "processing", ownerToken: randomUUID() });
        changeBeforeRepair(() => control.setEx(key, 600, other));
        expect(await start()).toEqual({ status: "processing" });
        expect(await control.get(key)).toBe(other);
    });

    it("replays a result that replaced the record meanwhile", async () => {
        await control.set(key, "{not json");
        changeBeforeRepair(() => control.setEx(key, 600, completedRecord));
        expect(await start()).toEqual({ status: "completed", result: RESULT });
    });

    it("claims normally when the record disappeared meanwhile", async () => {
        await control.set(key, "{not json");
        changeBeforeRepair(() => control.del(key));
        const claim = await own();
        expect(await completeIdempotentOperation(claim, TTL, RESULT)).toBe("applied");
    });

    it("stops after a few attempts while the record keeps changing", async () => {
        await control.set(key, "{broken");
        let version = 0;
        changeBeforeRepair(() => control.set(key, `{broken ${++version}`), 10);
        expect(await start()).toEqual({ status: "processing" });
        expect(version).toBe(3);
        expect(await control.get(key)).toBe("{broken 3");
    });
});

describe("results that must be verified before replay", () => {
    const EVIDENCE = { version: 1, ids: ["one"] };
    const verified = (verify: (result: typeof RESULT, evidence: unknown) => Promise<boolean>) =>
        startIdempotentOperation(key, TTL, isResult, verify);
    const complete = async () => {
        expect(await completeIdempotentOperation(await own(), TTL, RESULT, EVIDENCE)).toBe("applied");
    };

    it("passes the stored evidence to the check and does not return it", async () => {
        await complete();
        const before = await snapshot();
        const verify = vi.fn(async () => true);
        expect(await verified(verify)).toEqual({ status: "completed", result: RESULT });
        expect(verify).toHaveBeenCalledWith(RESULT, EVIDENCE);
        expect(await snapshot()).toEqual(before);
    });

    it("gives a stale result to exactly one of many callers", async () => {
        await complete();
        const results = await Promise.all(Array.from({ length: 10 }, () => verified(async () => false)));
        const owners = results.filter((result) => result.status === "started");
        expect(owners).toHaveLength(1);
        expect(results.filter((result) => result.status === "processing")).toHaveLength(9);
        expect(await completeIdempotentOperation(owners[0].claim, TTL, RESULT)).toBe("applied");
    });

    it("respects a claim that replaced the stale result during the check", async () => {
        await complete();
        const other = JSON.stringify({ status: "processing", ownerToken: randomUUID() });
        expect(await verified(async () => {
            await control.setEx(key, 600, other);
            return false;
        })).toEqual({ status: "processing" });
        expect(await control.get(key)).toBe(other);
        expect(await control.ttl(key)).toBeLessThanOrEqual(600);
    });

    it("checks a newer result on its own evidence", async () => {
        await complete();
        const newer = JSON.stringify({ status: "completed", result: RESULT, evidence: "newer" });
        expect(await verified(async (_result, evidence) => {
            if (evidence === "newer") return true;
            await control.setEx(key, 600, newer);
            return false;
        })).toEqual({ status: "completed", result: RESULT });
        expect(await control.get(key)).toBe(newer);
    });

    it("stops after a few attempts while newer results keep going stale", async () => {
        await complete();
        let version = 0;
        const verify = vi.fn(async () => {
            await control.setEx(key, 600, JSON.stringify({ status: "completed", result: RESULT, evidence: ++version }));
            return false;
        });
        expect(await verified(verify)).toEqual({ status: "processing" });
        expect(verify).toHaveBeenCalledTimes(3);
        expect(JSON.parse((await control.get(key)) ?? "{}")).toMatchObject({ evidence: 3 });
    });

    it("neither replays nor claims when the check fails", async () => {
        await complete();
        const before = await snapshot();
        expect(await verified(async () => { throw new Error("Synthetic database outage"); }))
            .toEqual({ status: "unverified" });
        expect(await snapshot()).toEqual(before);
    });

    it("does not report a claim it could not confirm", async () => {
        await complete();
        const before = await snapshot();
        vi.spyOn(app, "eval").mockRejectedValueOnce(new Error("Synthetic lost connection"));
        expect(await verified(async () => false)).toEqual({ status: "unverified" });
        expect(await snapshot()).toEqual(before);
    });

    it("does not check claims or results it would not replay", async () => {
        const verify = vi.fn(async () => true);
        await control.setEx(key, 600, JSON.stringify({ status: "processing" }));
        expect(await verified(verify)).toEqual({ status: "processing" });
        await control.setEx(key, 600, "{not json");
        expect((await verified(verify)).status).toBe("started");
        expect(verify).not.toHaveBeenCalled();
    });
    afterEach(() => { vi.restoreAllMocks(); });
});

it("treats an operational failure as unavailable and leaves the record alone", async () => {
    const claim = await own();
    const before = await snapshot();
    const closed = control.duplicate();
    connection.client = closed;
    expect(await start()).toEqual({ status: "unavailable" });
    expect(await completeIdempotentOperation(claim, TTL, RESULT)).toBe("unavailable");
    expect(await releaseIdempotentOperation(claim)).toBe("unavailable");
    expect(await snapshot()).toEqual(before);
});
