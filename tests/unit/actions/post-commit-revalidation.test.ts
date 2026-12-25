import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    logError: vi.fn(), revalidatePath: vi.fn(), updateTag: vi.fn(), redis: vi.fn(),
}));
vi.mock("@/lib/utils/logging", () => ({ logError: mocks.logError }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath, updateTag: mocks.updateTag }));
vi.mock("@/lib/actions/analytics/redis-cache", () => ({ revalidateRedisAnalyticsCache: mocks.redis }));

const { invalidateEach, revalidateCommitted } = await import("@/lib/actions/post-commit-revalidation");
const { revalidateAnalyticsCache } = await import("@/lib/actions/analytics/cache");
const { revalidateDashboardCache } = await import("@/lib/actions/dashboard/cache");
const { revalidateStudentsCache } = await import("@/lib/actions/student/cache");
const { POST_COMMIT_REDIS_TIMEOUT_MS } = await import("@/lib/utils/with-timeout");

const failure = new Error("cache down");
const attempted = () => [
    ...mocks.updateTag.mock.calls, ...mocks.revalidatePath.mock.calls,
].map(([target]) => target as string).sort();

beforeEach(() => {
    vi.resetAllMocks();
    mocks.redis.mockResolvedValue(undefined);
});
afterEach(() => { vi.useRealTimers(); });

describe("revalidateCommitted", () => {
    it("attempts later steps after a throw and a rejection, and logs both", async () => {
        const last = vi.fn();
        await expect(revalidateCommitted("Synthetic change", [
            () => { throw failure; },
            () => Promise.reject(failure),
            last,
        ])).resolves.toBeUndefined();
        expect(last).toHaveBeenCalledTimes(1);
        expect(mocks.logError).toHaveBeenCalledTimes(2);
    });
});

describe("invalidateEach", () => {
    it("attempts every step, logs the extra failures and throws the first one", () => {
        const second = new Error("second");
        const last = vi.fn();
        expect(() => invalidateEach([
            () => { throw failure; }, () => { throw second; }, last,
        ])).toThrow(failure);
        expect(last).toHaveBeenCalledTimes(1);
        expect(mocks.logError.mock.calls.map(([, error]) => error)).toEqual([second]);
    });
});

describe("cache helpers cover every key even when all of them fail", () => {
    beforeEach(() => {
        for (const invalidate of [mocks.updateTag, mocks.revalidatePath]) {
            invalidate.mockImplementation(() => { throw failure; });
        }
    });

    it("students", () => {
        expect(() => revalidateStudentsCache("s", "x")).toThrow(failure);
        expect(attempted()).toEqual([
            "/students", "/students/x", "student-detail", "student-detail:item:x", "students", "students:school:s",
        ]);
    });

    it("dashboard", () => {
        expect(() => revalidateDashboardCache()).toThrow(failure);
        expect(attempted()).toEqual(["/dashboard", "dashboard", "schools"]);
    });

    it("analytics, after a Redis rejection", async () => {
        mocks.redis.mockRejectedValue(new Error("redis down"));
        await expect(revalidateAnalyticsCache("s")).rejects.toThrow("redis down");
        expect(attempted()).toEqual(["/analytics", "analytics", "analytics-overview", "analytics:school:s"]);
    });
});

it("does not wait forever for a Redis client that is reconnecting", async () => {
    vi.useFakeTimers();
    mocks.redis.mockReturnValue(new Promise(() => undefined));
    const committed = revalidateCommitted("Synthetic change", [() => revalidateAnalyticsCache("s")]);
    await vi.advanceTimersByTimeAsync(POST_COMMIT_REDIS_TIMEOUT_MS);
    await committed;
    expect(attempted()).toHaveLength(4);
    expect(mocks.logError).toHaveBeenCalledTimes(1);
});
