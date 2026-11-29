import type { AnalyticsData, CoverageCountMismatch } from "./types";

/**
 * Screening coverage is capped per class, then summed. Capping only the total
 * would let a class screened above its planned count hide another class's
 * unscreened students, and silently report 100%.
 */

export interface ClassCoverageCount {
    /** Distinguishes equal class names across schools in the system overview. */
    schoolId: string;
    className: string;
    expected: number;
    assessed: number;
}

export interface ExpectedClassCount {
    schoolId: string;
    className: string;
    expected: number;
}

export interface AssessedClassCount {
    schoolId: string;
    className: string;
    assessed: number;
}

export interface ScreeningCoverage {
    /** null when no class has a planned count (nothing to divide by). */
    coveragePercent: number | null;
    expectedTotal: number;
    covered: number;
    studentsWithoutAssessment: number;
    mismatches: CoverageCountMismatch[];
    /** Screened students above their class's planned count. */
    uncountedStudents: number;
}

function classKey(schoolId: string, className: string): string {
    return JSON.stringify([schoolId, className]);
}

/**
 * Joins planned and screened counts per class. A class with results but no
 * term row gets expected 0, so every screened student lands in a class.
 * A term row of 0 means the same thing ("not set"): the action schema needs
 * at least 1, but lifecycle provisioning copies `SchoolClass.expectedStudentCount`,
 * whose column default is 0.
 */
export function mergeClassCoverageCounts(
    expected: readonly ExpectedClassCount[],
    assessed: readonly AssessedClassCount[],
): ClassCoverageCount[] {
    const byClass = new Map<string, ClassCoverageCount>();
    const entryFor = (schoolId: string, className: string): ClassCoverageCount => {
        const key = classKey(schoolId, className);
        const existing = byClass.get(key);
        if (existing) return existing;
        const created = { schoolId, className, expected: 0, assessed: 0 };
        byClass.set(key, created);
        return created;
    };

    for (const row of expected) {
        entryFor(row.schoolId, row.className).expected += row.expected;
    }
    for (const row of assessed) {
        entryFor(row.schoolId, row.className).assessed += row.assessed;
    }
    return Array.from(byClass.values());
}

function compareMismatches(
    left: CoverageCountMismatch,
    right: CoverageCountMismatch,
): number {
    const overDiff =
        right.assessed - right.expected - (left.assessed - left.expected);
    return overDiff !== 0
        ? overDiff
        : left.className.localeCompare(right.className, "th");
}

export function calculateScreeningCoverage(
    classes: readonly ClassCoverageCount[],
): ScreeningCoverage {
    let expectedTotal = 0;
    let covered = 0;
    let studentsWithoutAssessment = 0;
    const mismatches: CoverageCountMismatch[] = [];

    for (const { className, expected, assessed } of classes) {
        expectedTotal += expected;
        covered += Math.min(assessed, expected);
        studentsWithoutAssessment += Math.max(0, expected - assessed);
        if (assessed > expected) {
            mismatches.push({ className, expected, assessed });
        }
    }

    mismatches.sort(compareMismatches);
    return {
        coveragePercent:
            expectedTotal > 0
                ? Math.round((covered / expectedTotal) * 100)
                : null,
        expectedTotal,
        covered,
        studentsWithoutAssessment,
        mismatches,
        uncountedStudents: mismatches.reduce(
            (sum, row) => sum + row.assessed - row.expected,
            0,
        ),
    };
}

export interface SchoolPlannedCountSummary {
    /** Schools with a class whose planned count (> 0) is below its screened count. */
    schoolsWithCountMismatch: number;
    /** Schools with results in the term but no planned total (no rows, or only 0). */
    schoolsWithoutPlannedCounts: number;
}

/**
 * Keeps "set too low" apart from "never set": a school without any planned
 * count did not set anything lower than it screened.
 */
export function summarizeSchoolPlannedCounts(
    classes: readonly ClassCoverageCount[],
): SchoolPlannedCountSummary {
    const totals = new Map<string, { expected: number; assessed: number }>();
    const withMismatch = new Set<string>();

    for (const { schoolId, expected, assessed } of classes) {
        const total = totals.get(schoolId) ?? { expected: 0, assessed: 0 };
        totals.set(schoolId, {
            expected: total.expected + expected,
            assessed: total.assessed + assessed,
        });
        if (expected > 0 && assessed > expected) withMismatch.add(schoolId);
    }

    let schoolsWithoutPlannedCounts = 0;
    for (const { expected, assessed } of totals.values()) {
        if (expected === 0 && assessed > 0) schoolsWithoutPlannedCounts += 1;
    }
    return {
        schoolsWithCountMismatch: withMismatch.size,
        schoolsWithoutPlannedCounts,
    };
}

export type CoverageFields = Pick<
    AnalyticsData,
    | "totalStudents"
    | "studentsWithoutAssessment"
    | "screeningCoveragePercent"
    | "coverageCountMismatches"
    | "coverageUncountedStudents"
>;

const NO_COVERAGE: CoverageFields = {
    totalStudents: null,
    studentsWithoutAssessment: null,
    screeningCoveragePercent: null,
    coverageCountMismatches: [],
    coverageUncountedStudents: 0,
};

/**
 * Coverage needs one term's planned counts; a multi-term scope keeps every
 * coverage figure null. So does a single term without a planned total (no
 * term rows, or only 0 rows): nothing was set, so no class was set "too
 * low", and the UI says only that counts are missing. With a partial plan,
 * classes still at 0 stay listed, because the percentage excludes them.
 */
export function buildCoverageFields(
    expectedRows: readonly ExpectedClassCount[],
    assessedByClass: readonly AssessedClassCount[],
    isSingleTerm: boolean,
): CoverageFields {
    if (!isSingleTerm) return NO_COVERAGE;
    const coverage = calculateScreeningCoverage(
        mergeClassCoverageCounts(expectedRows, assessedByClass),
    );
    if (coverage.expectedTotal === 0) return NO_COVERAGE;
    return {
        totalStudents: coverage.expectedTotal,
        studentsWithoutAssessment: coverage.studentsWithoutAssessment,
        screeningCoveragePercent: coverage.coveragePercent,
        coverageCountMismatches: coverage.mismatches,
        coverageUncountedStudents: coverage.uncountedStudents,
    };
}
