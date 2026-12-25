import type { ActivityWorkspaceProps } from "./types";

/**
 * Identifies the student, screening and return context on screen. Equivalent
 * props give the same key, whatever object or property order they arrive in.
 */
export function getWorkspaceKey({
    studentId,
    phqResultId,
    returnContext = {},
}: Pick<ActivityWorkspaceProps, "studentId" | "phqResultId" | "returnContext">): string {
    const context = Object.entries(returnContext)
        .filter(([, value]) => value !== undefined)
        .sort(([first], [second]) => first.localeCompare(second));
    return JSON.stringify([studentId, phqResultId ?? null, context]);
}
