import { describe, expect, it } from "vitest";
import {
    buildCoverageFields,
    calculateScreeningCoverage,
    mergeClassCoverageCounts,
    summarizeSchoolPlannedCounts,
    type AssessedClassCount,
    type ClassCoverageCount,
    type ExpectedClassCount,
} from "@/lib/actions/analytics/coverage";

function classCount(
    className: string,
    expected: number,
    assessed: number,
    schoolId = "school-1",
): ClassCoverageCount {
    return { schoolId, className, expected, assessed };
}

describe("calculateScreeningCoverage", () => {
    it("caps an over-counted class so it cannot hide another class's gap", () => {
        const coverage = calculateScreeningCoverage([
            classCount("ม.1/1", 30, 35),
            classCount("ม.1/2", 30, 25),
        ]);

        expect(coverage).toEqual({
            coveragePercent: 92,
            expectedTotal: 60,
            covered: 55,
            studentsWithoutAssessment: 5,
            mismatches: [{ className: "ม.1/1", expected: 30, assessed: 35 }],
            uncountedStudents: 5,
        });
    });

    it("reports 100% and no mismatch when every class is exact", () => {
        const coverage = calculateScreeningCoverage([
            classCount("ม.1/1", 30, 30),
            classCount("ม.1/2", 28, 28),
        ]);

        expect(coverage.coveragePercent).toBe(100);
        expect(coverage.studentsWithoutAssessment).toBe(0);
        expect(coverage.mismatches).toEqual([]);
        expect(coverage.uncountedStudents).toBe(0);
    });

    it("has no percent when nothing is planned, and lists the screened class as a mismatch", () => {
        const coverage = calculateScreeningCoverage([classCount("ม.1/1", 0, 4)]);

        expect(coverage.coveragePercent).toBeNull();
        expect(coverage.mismatches).toEqual([
            { className: "ม.1/1", expected: 0, assessed: 4 },
        ]);
        expect(coverage.uncountedStudents).toBe(4);
    });

    it("has no percent without classes", () => {
        expect(calculateScreeningCoverage([])).toMatchObject({
            coveragePercent: null,
            expectedTotal: 0,
            studentsWithoutAssessment: 0,
            mismatches: [],
            uncountedStudents: 0,
        });
    });

    it("sorts mismatches by the over-count, largest first", () => {
        const coverage = calculateScreeningCoverage([
            classCount("ม.1/1", 30, 31),
            classCount("ม.1/2", 30, 40),
            classCount("ม.1/3", 0, 5),
        ]);

        expect(coverage.mismatches.map((row) => row.className)).toEqual([
            "ม.1/2",
            "ม.1/3",
            "ม.1/1",
        ]);
    });

    it("sums coverage across schools", () => {
        const coverage = calculateScreeningCoverage([
            classCount("ม.1/1", 10, 12, "school-a"),
            classCount("ม.1/2", 10, 11, "school-a"),
            classCount("ม.1/1", 10, 8, "school-b"),
        ]);

        expect(coverage.coveragePercent).toBe(93);
    });
});

describe("summarizeSchoolPlannedCounts", () => {
    it("separates schools set too low from schools that never set a count", () => {
        const summary = summarizeSchoolPlannedCounts([
            classCount("ม.1/1", 10, 12, "over"),
            classCount("ม.1/2", 10, 11, "over"),
            classCount("ม.1/1", 0, 4, "no-rows"),
            classCount("ม.1/1", 0, 3, "zero-rows"),
            classCount("ม.1/2", 0, 0, "zero-rows"),
            classCount("ม.1/1", 20, 18, "normal"),
            classCount("ม.1/1", 15, 0, "not-screened"),
        ]);

        expect(summary).toEqual({
            schoolsWithCountMismatch: 1,
            schoolsWithoutPlannedCounts: 2,
        });
    });

    it("counts a partly planned school with a screened unplanned class", () => {
        expect(
            summarizeSchoolPlannedCounts([
                classCount("ม.1/1", 20, 18, "partial"),
                classCount("ม.1/2", 0, 5, "partial"),
            ]),
        ).toEqual({ schoolsWithCountMismatch: 0, schoolsWithoutPlannedCounts: 1 });
    });

    it("counts a school that is over-counted and partly planned in both", () => {
        expect(
            summarizeSchoolPlannedCounts([
                classCount("ม.1/1", 10, 12, "both"),
                classCount("ม.1/2", 0, 2, "both"),
            ]),
        ).toEqual({ schoolsWithCountMismatch: 1, schoolsWithoutPlannedCounts: 1 });
    });

    it("ignores an unplanned class without results", () => {
        expect(
            summarizeSchoolPlannedCounts([
                classCount("ม.1/1", 20, 18, "planned"),
                classCount("ม.1/2", 0, 0, "planned"),
            ]),
        ).toEqual({ schoolsWithCountMismatch: 0, schoolsWithoutPlannedCounts: 0 });
    });
});

function expectedRow(className: string, expected: number): ExpectedClassCount {
    return { schoolId: "school-1", className, expected };
}

function assessedRow(className: string, assessed: number): AssessedClassCount {
    return { schoolId: "school-1", className, assessed };
}

const NO_COVERAGE = {
    totalStudents: null,
    studentsWithoutAssessment: null,
    screeningCoveragePercent: null,
    coverageCountMismatches: [],
    coverageUncountedStudents: 0,
};

describe("buildCoverageFields", () => {
    const screened = [assessedRow("ม.1/1", 4), assessedRow("ม.1/2", 2)];

    it("has no coverage and no mismatch for a term without term rows", () => {
        expect(buildCoverageFields([], screened, true)).toEqual(NO_COVERAGE);
    });

    it("treats a term whose rows are all 0 the same as one without rows", () => {
        const zeroRows = [expectedRow("ม.1/1", 0), expectedRow("ม.1/2", 0)];

        expect(buildCoverageFields(zeroRows, screened, true)).toEqual(NO_COVERAGE);
    });

    it("lists a no-row class and a zero-row class with expected 0 in a partial plan", () => {
        const fields = buildCoverageFields(
            [expectedRow("ม.1/1", 30), expectedRow("ม.1/2", 0)],
            [
                assessedRow("ม.1/1", 30),
                assessedRow("ม.1/2", 2),
                assessedRow("ม.1/3", 5),
            ],
            true,
        );

        expect(fields).toEqual({
            totalStudents: 30,
            studentsWithoutAssessment: 0,
            screeningCoveragePercent: 100,
            coverageCountMismatches: [
                { className: "ม.1/3", expected: 0, assessed: 5 },
                { className: "ม.1/2", expected: 0, assessed: 2 },
            ],
            coverageUncountedStudents: 7,
        });
    });

    it("keeps reporting a normal over-count", () => {
        const fields = buildCoverageFields(
            [expectedRow("ม.1/1", 30), expectedRow("ม.1/2", 30)],
            [assessedRow("ม.1/1", 35), assessedRow("ม.1/2", 25)],
            true,
        );

        expect(fields).toEqual({
            totalStudents: 60,
            studentsWithoutAssessment: 5,
            screeningCoveragePercent: 92,
            coverageCountMismatches: [
                { className: "ม.1/1", expected: 30, assessed: 35 },
            ],
            coverageUncountedStudents: 5,
        });
    });

    it("has no coverage for a multi-term scope", () => {
        expect(
            buildCoverageFields([expectedRow("ม.1/1", 30)], screened, false),
        ).toEqual(NO_COVERAGE);
    });
});

describe("mergeClassCoverageCounts", () => {
    it("keeps a screened class without a term row, with expected 0", () => {
        const merged = mergeClassCoverageCounts(
            [{ schoolId: "school-1", className: "ม.1/1", expected: 30 }],
            [
                { schoolId: "school-1", className: "ม.1/1", assessed: 20 },
                { schoolId: "school-1", className: "ม.9/9", assessed: 2 },
            ],
        );

        expect(merged).toEqual([
            classCount("ม.1/1", 30, 20),
            classCount("ม.9/9", 0, 2),
        ]);
        expect(merged.reduce((sum, row) => sum + row.assessed, 0)).toBe(22);
    });

    it("keeps equal class names of different schools apart", () => {
        const merged = mergeClassCoverageCounts(
            [
                { schoolId: "school-a", className: "ม.1/1", expected: 10 },
                { schoolId: "school-b", className: "ม.1/1", expected: 20 },
            ],
            [{ schoolId: "school-b", className: "ม.1/1", assessed: 5 }],
        );

        expect(merged).toEqual([
            classCount("ม.1/1", 10, 0, "school-a"),
            classCount("ม.1/1", 20, 5, "school-b"),
        ]);
    });
});
