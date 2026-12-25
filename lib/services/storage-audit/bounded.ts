/** Rows or directory entries handled together, so memory does not grow with the data. */
export const BATCH_SIZE = 500;
const INSPECT_CONCURRENCY = 16;

/** Maps in order while running at most `INSPECT_CONCURRENCY` calls at a time. */
export async function mapBounded<T, R>(
    items: readonly T[],
    map: (item: T) => Promise<R>,
): Promise<R[]> {
    const results: R[] = [];
    for (let start = 0; start < items.length; start += INSPECT_CONCURRENCY) {
        const chunk = items.slice(start, start + INSPECT_CONCURRENCY);
        results.push(...(await Promise.all(chunk.map(map))));
    }
    return results;
}

/** Yields keyset pages until one is not full. */
export async function* readPages<T extends { id: string }>(
    readPage: (afterId: string | null, take: number) => Promise<T[]>,
): AsyncGenerator<T[]> {
    let afterId: string | null = null;
    while (true) {
        const page: T[] = await readPage(afterId, BATCH_SIZE);
        if (page.length > 0) yield page;
        const last = page.at(-1);
        if (!last || page.length < BATCH_SIZE) return;
        afterId = last.id;
    }
}

export async function* inBatches<T>(items: AsyncIterable<T>): AsyncGenerator<T[]> {
    let batch: T[] = [];
    for await (const item of items) {
        batch.push(item);
        if (batch.length === BATCH_SIZE) {
            yield batch;
            batch = [];
        }
    }
    if (batch.length > 0) yield batch;
}
