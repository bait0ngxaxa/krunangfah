import { logError } from "@/lib/utils/logging";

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
