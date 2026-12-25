import { logError } from "@/lib/utils/logging";

/**
 * Attempts every independent invalidation of one cache helper, so a failing step
 * does not leave the others stale. It still throws: callers decide whether the
 * failure matters, normally through `revalidateCommitted`.
 */
export function invalidateEach(steps: readonly (() => void)[]): void {
    const errors: unknown[] = [];
    for (const step of steps) {
        try {
            step();
        } catch (error) {
            errors.push(error);
        }
    }
    if (errors.length === 0) return;
    for (const error of errors.slice(1)) {
        logError("Additional cache invalidation step failed:", error);
    }
    throw errors[0];
}

/**
 * Runs cache invalidation for data that is already committed. Each step is
 * attempted and a failure is only logged, because stale cache must not make a
 * saved change look unsaved.
 */
export async function revalidateCommitted(
    context: string,
    steps: readonly (() => void | Promise<void>)[],
): Promise<void> {
    for (const step of steps) {
        try {
            await step();
        } catch (error) {
            logError(`${context} cache invalidation failed after commit:`, error);
        }
    }
}
