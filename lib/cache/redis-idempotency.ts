import { randomUUID } from "node:crypto";
import { getRedisClient } from "@/lib/cache/redis";
import { logError } from "@/lib/utils/logging";

/** A record can expire or change between two commands; look again, but never forever. */
const MAX_CLAIM_ATTEMPTS = 3;

// Both scripts compare the whole stored value inside Redis when they run. A
// command that was queued or delayed therefore cannot touch a newer record.
const REPLACE_IF_UNCHANGED_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
    redis.call("SET", KEYS[1], ARGV[2], "EX", ARGV[3])
    return 1
end
return 0
`;
const DELETE_IF_UNCHANGED_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("DEL", KEYS[1])
end
return 0
`;

/** Proof that this operation acquired the key. Keep it on the server. */
export interface IdempotencyClaim {
    key: string;
    ownerToken: string;
}

export type IdempotencyStartResult<T> =
    | { status: "started"; claim: IdempotencyClaim }
    | { status: "processing" }
    | { status: "completed"; result: T }
    | { status: "unavailable" };

/** "lost" means the claim had expired or been replaced, so nothing was changed. */
export type ClaimSettlement = "applied" | "lost" | "unavailable";

type RedisClient = NonNullable<Awaited<ReturnType<typeof getRedisClient>>>;

function serializeClaim({ ownerToken }: IdempotencyClaim): string {
    return JSON.stringify({ status: "processing", ownerToken });
}

function parseRecord(value: string): Record<string, unknown> | null {
    try {
        const parsed: unknown = JSON.parse(value);
        return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : null;
    } catch {
        return null;
    }
}

async function replaceIfUnchanged(
    client: RedisClient,
    key: string,
    expected: string,
    next: string,
    ttlSeconds: number,
): Promise<boolean> {
    const replaced: unknown = await client.eval(REPLACE_IF_UNCHANGED_SCRIPT, {
        keys: [key],
        arguments: [expected, next, ttlSeconds.toString()],
    });
    return replaced === 1;
}

/**
 * Claims a key, or reports who already has it. A stored result is replayed only
 * if `isReplayable` accepts it. An unusable record is exchanged for a new claim
 * in one step, so of several callers repairing it exactly one becomes the owner.
 */
export async function startIdempotentOperation<T>(
    key: string,
    ttlSeconds: number,
    isReplayable: (result: unknown) => result is T,
): Promise<IdempotencyStartResult<T>> {
    try {
        const client = await getRedisClient();
        if (!client) return { status: "unavailable" };

        const claim: IdempotencyClaim = { key, ownerToken: randomUUID() };
        const processing = serializeClaim(claim);
        for (let attempt = 0; attempt < MAX_CLAIM_ATTEMPTS; attempt++) {
            const acquired: unknown = await client.sendCommand([
                "SET",
                key,
                processing,
                "NX",
                "EX",
                ttlSeconds.toString(),
            ]);
            if (acquired === "OK") return { status: "started", claim };

            const existing = await client.get(key);
            if (existing === null) continue;

            const record = parseRecord(existing);
            // Includes claims from earlier releases, which have no owner token.
            if (record?.status === "processing") return { status: "processing" };
            if (record?.status === "completed" && isReplayable(record.result)) {
                return { status: "completed", result: record.result };
            }
            if (await replaceIfUnchanged(client, key, existing, processing, ttlSeconds)) {
                return { status: "started", claim };
            }
        }
        // The record kept changing, so another request is working with it.
        return { status: "processing" };
    } catch (error) {
        logError("Redis idempotency start error:", error);
        return { status: "unavailable" };
    }
}

/** Stores the result only while the claim is still the one in Redis. */
export async function completeIdempotentOperation(
    claim: IdempotencyClaim,
    ttlSeconds: number,
    result: unknown,
): Promise<ClaimSettlement> {
    try {
        const client = await getRedisClient();
        if (!client) return "unavailable";
        const completed = await replaceIfUnchanged(
            client,
            claim.key,
            serializeClaim(claim),
            JSON.stringify({ status: "completed", result }),
            ttlSeconds,
        );
        return completed ? "applied" : "lost";
    } catch (error) {
        logError("Redis idempotency complete error:", error);
        return "unavailable";
    }
}

/** Releases the key only while the claim is still the one in Redis. */
export async function releaseIdempotentOperation(
    claim: IdempotencyClaim,
): Promise<ClaimSettlement> {
    try {
        const client = await getRedisClient();
        if (!client) return "unavailable";
        const deleted: unknown = await client.eval(DELETE_IF_UNCHANGED_SCRIPT, {
            keys: [claim.key],
            arguments: [serializeClaim(claim)],
        });
        return deleted === 1 ? "applied" : "lost";
    } catch (error) {
        logError("Redis idempotency release error:", error);
        return "unavailable";
    }
}
