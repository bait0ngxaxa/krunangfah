import { createClient } from "redis";

export type TestRedisClient = ReturnType<typeof createClient>;

/** Written by the provisioning script, so no other Redis can pass for the test one. */
const MARKER_KEY = "krunangfah-integration";

/** Fails instead of skipping: these suites prove nothing without a real Redis. */
export function getTestRedisUrl(
    env: Readonly<Record<string, string | undefined>> = process.env,
): string {
    const url = env.TEST_REDIS_URL ? URL.parse(env.TEST_REDIS_URL) : null;
    if (!url) throw new Error("Set TEST_REDIS_URL for the disposable integration Redis.");
    if (
        url.protocol !== "redis:" || url.hostname !== "127.0.0.1" || !url.port ||
        url.port === "6379" || !url.password
    ) {
        throw new Error("Integration Redis must use its own password-protected loopback port.");
    }
    return url.href;
}

/** Connects only to the Redis that was provisioned for this run. */
export async function connectTestRedis(): Promise<TestRedisClient> {
    const client = createClient({ url: getTestRedisUrl() });
    client.on("error", () => undefined);
    await client.connect();
    const marker = await client.get(MARKER_KEY);
    if (!marker || marker !== process.env.TEST_DATABASE_AUTHORIZATION) {
        client.destroy();
        throw new Error("Disposable integration Redis could not be verified.");
    }
    return client;
}

export async function deleteTestKeys(client: TestRedisClient, prefix: string): Promise<void> {
    const keys: string[] = [];
    for await (const batch of client.scanIterator({ MATCH: `${prefix}*` })) keys.push(...batch);
    if (keys.length > 0) await client.del(keys);
}
