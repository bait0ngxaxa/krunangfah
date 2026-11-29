/** Shown for a class that has no SchoolClassTerm row in the selected term. */
export const CLASS_NOT_IN_TERM_LABEL = "ไม่มีในเทอมนี้";

interface TermScopedCount {
    expectedStudentCount: number | null;
}

/** A class absent from the term adds nothing to that term's denominator. */
export function sumExpectedStudentCounts(
    classes: ReadonlyArray<TermScopedCount>,
): number {
    return classes.reduce(
        (sum, schoolClass) => sum + (schoolClass.expectedStudentCount ?? 0),
        0,
    );
}

export function formatClassStudentCount(count: number | null): string {
    return count === null ? CLASS_NOT_IN_TERM_LABEL : `${count} คน`;
}

/** What committing a typed per-class count should do. */
export type StudentCountCommit =
    | { kind: "none" }
    | { kind: "revert" }
    | { kind: "invalid" }
    | { kind: "save"; value: number };

const WHOLE_NUMBER = /^\d+$/;

/**
 * Clearing the input never removes a class from a term, so an empty draft
 * reverts to the saved count (or is a no-op when the class is absent).
 */
export function resolveStudentCountCommit(
    draft: string,
    savedCount: number | null,
    max: number,
): StudentCountCommit {
    const trimmed = draft.trim();
    if (trimmed === "") {
        return savedCount === null ? { kind: "none" } : { kind: "revert" };
    }
    const value = parseStudentCount(trimmed, max);
    if (value === null) return { kind: "invalid" };
    if (value === savedCount) return { kind: "none" };
    return { kind: "save", value };
}

/** A whole number in `1..max`, or null. Rejects decimals, signs and exponents. */
export function parseStudentCount(value: string, max: number): number | null {
    const trimmed = value.trim();
    if (!WHOLE_NUMBER.test(trimmed)) return null;

    const parsed = Number(trimmed);
    return parsed >= 1 && parsed <= max ? parsed : null;
}

export function formatStudentCountRange(max: number): string {
    return `ต้องเป็นจำนวนเต็ม 1–${max}`;
}
