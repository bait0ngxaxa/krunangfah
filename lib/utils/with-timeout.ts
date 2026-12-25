export const UPLOAD_ACTION_TIMEOUT_MS = 45_000;
/**
 * node-redis queues commands while it reconnects, so a Redis call made after a
 * PostgreSQL commit could otherwise hold back the committed result indefinitely.
 */
export const POST_COMMIT_REDIS_TIMEOUT_MS = 3_000;

export class OperationTimeoutError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "OperationTimeoutError";
    }
}

export async function withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    timeoutMessage: string,
): Promise<T> {
    let timeoutId: ReturnType<typeof globalThis.setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = globalThis.setTimeout(() => {
            reject(new OperationTimeoutError(timeoutMessage));
        }, timeoutMs);
    });

    try {
        return await Promise.race([promise, timeoutPromise]);
    } finally {
        if (timeoutId !== undefined) {
            globalThis.clearTimeout(timeoutId);
        }
    }
}
