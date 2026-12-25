import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";

export type RowLock = (tx: Prisma.TransactionClient) => Promise<unknown>;

// Queue each contender on a separate connection. Observe the entire wait
// chain (including tuple waiters) before releasing the blocker.
export async function runContenders<T>(lock: RowLock, ...actions: (() => Promise<T>)[]): Promise<T[]> {
    const requests: Promise<T>[] = [];
    try {
        await prisma.$transaction(async (tx) => {
            await lock(tx);
            for (const action of actions) {
                const request = action();
                requests.push(request);
                const settled = request.then(() => true, () => true);
                const deadline = Date.now() + 3000;
                while (true) {
                    const [row] = await tx.$queryRaw<{ waiting: number }[]>`
                        WITH RECURSIVE blocked(pid) AS (
                            SELECT pg_backend_pid()
                            UNION
                            SELECT l.pid FROM pg_locks l JOIN blocked b
                            ON b.pid = ANY(pg_blocking_pids(l.pid)) WHERE NOT l.granted
                        ) SELECT (count(*) - 1)::int AS waiting FROM blocked
                    `;
                    if (row.waiting === requests.length) break;
                    if (Date.now() >= deadline) throw new Error("Expected overlapping PostgreSQL lock waits");
                    if (await Promise.race([settled, new Promise(resolve => setTimeout(resolve, 10))])) {
                        throw new Error("Contender completed before the blocker released");
                    }
                }
            }
        }, { timeout: 9000 });
    } finally {
        await Promise.allSettled(requests);
    }
    return Promise.all(requests);
}
