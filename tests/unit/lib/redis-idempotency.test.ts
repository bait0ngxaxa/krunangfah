import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    completeIdempotentOperation,
    releaseIdempotentOperation,
    startIdempotentOperation,
} from "@/lib/cache/redis-idempotency";

const mocks = vi.hoisted(() => ({
    getRedisClient: vi.fn(),
    sendCommand: vi.fn(),
    get: vi.fn(),
    eval: vi.fn(),
    logError: vi.fn(),
}));

vi.mock("@/lib/cache/redis", () => ({ getRedisClient: mocks.getRedisClient }));
vi.mock("@/lib/utils/logging", () => ({ logError: mocks.logError }));

const isText = (value: unknown): value is string => typeof value === "string";
const start = () => startIdempotentOperation("idem:test", 1800, isText);
const claim = { key: "idem:test", ownerToken: "owner" };
const processing = JSON.stringify({ status: "processing", ownerToken: "owner" });

// Atomicity is covered against a real Redis in redis-claim-ownership.test.ts.
describe("lib/redis-idempotency", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.getRedisClient.mockResolvedValue({
            sendCommand: mocks.sendCommand, get: mocks.get, eval: mocks.eval,
        });
        mocks.sendCommand.mockResolvedValue("OK");
        mocks.eval.mockResolvedValue(1);
    });

    it("claims with SET NX EX and a new owner token each time", async () => {
        const [first, second] = [await start(), await start()];
        if (first.status !== "started" || second.status !== "started") throw new Error("Expected claims");
        expect(first.claim.ownerToken).not.toBe(second.claim.ownerToken);
        expect(mocks.sendCommand).toHaveBeenNthCalledWith(1, [
            "SET", "idem:test",
            JSON.stringify({ status: "processing", ownerToken: first.claim.ownerToken }),
            "NX", "EX", "1800",
        ]);
    });

    it("reports another operation without its token", async () => {
        mocks.sendCommand.mockResolvedValue(null);
        mocks.get.mockResolvedValue(processing);
        expect(await start()).toEqual({ status: "processing" });
        expect(mocks.eval).not.toHaveBeenCalled();
    });

    it("returns a replayable completed result", async () => {
        mocks.sendCommand.mockResolvedValue(null);
        mocks.get.mockResolvedValue(JSON.stringify({ status: "completed", result: "ผลเดิม" }));
        expect(await start()).toEqual({ status: "completed", result: "ผลเดิม" });
    });

    it("passes keys, tokens and results to scripts only as arguments", async () => {
        expect(await completeIdempotentOperation(claim, 1800, "ผล")).toBe("applied");
        expect(await releaseIdempotentOperation(claim)).toBe("applied");
        const [[completeScript, complete], [releaseScript, release]] = mocks.eval.mock.calls;
        expect(complete).toEqual({
            keys: ["idem:test"],
            arguments: [processing, JSON.stringify({ status: "completed", result: "ผล" }), "1800"],
        });
        expect(release).toEqual({ keys: ["idem:test"], arguments: [processing] });
        for (const script of [completeScript, releaseScript]) expect(script).not.toMatch(/owner|idem:test/);
    });

    it("distinguishes a lost claim from an unavailable Redis", async () => {
        mocks.eval.mockResolvedValue(0);
        expect(await completeIdempotentOperation(claim, 1800, "ผล")).toBe("lost");
        expect(await releaseIdempotentOperation(claim)).toBe("lost");
        expect(mocks.logError).not.toHaveBeenCalled();

        mocks.getRedisClient.mockResolvedValue(null);
        expect(await start()).toEqual({ status: "unavailable" });
        expect(await completeIdempotentOperation(claim, 1800, "ผล")).toBe("unavailable");
        expect(await releaseIdempotentOperation(claim)).toBe("unavailable");
    });

    it("reports failures as unavailable and logs no record, token or result", async () => {
        const failure = new Error("connection lost");
        mocks.sendCommand.mockRejectedValue(failure);
        mocks.eval.mockRejectedValue(failure);
        expect(await start()).toEqual({ status: "unavailable" });
        expect(await completeIdempotentOperation(claim, 1800, "ผล")).toBe("unavailable");
        expect(await releaseIdempotentOperation(claim)).toBe("unavailable");
        expect(mocks.logError.mock.calls.map(([, error]) => error)).toEqual([failure, failure, failure]);
    });
});
