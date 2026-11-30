import { z } from "zod";
import {
    endOfBangkokDay,
    generateAcademicYearData,
    startOfBangkokDay,
} from "@/lib/utils/academic-year";

export interface AcademicYearFilterOption {
    id: string;
    year: number;
    semester: number;
    startDate: Date;
    endDate: Date;
}

interface ItemWithAcademicYear {
    academicYear?: AcademicYearFilterOption | null;
}

interface ItemWithAssessmentRound {
    assessmentRound: number;
}

export interface AcademicYearDateRange {
    startDate: Date;
    endDate: Date;
}

export type AcademicTermScope =
    | { kind: "all" }
    | {
          kind: "year";
          year: number;
          dateRange: AcademicYearDateRange;
      }
    | {
          kind: "term";
          academicYearId: string;
          year: number;
          semester: number;
          dateRange: AcademicYearDateRange;
      }
    | { kind: "invalid"; value: string };

export interface CareRecordAcademicTermFilter {
    academicYearId?: string;
    dateRange?: AcademicYearDateRange;
}

export function getUniqueAcademicYears<T extends AcademicYearFilterOption>(
    academicYears: readonly T[],
): T[] {
    return Array.from(
        new Map(academicYears.map((academicYear) => [academicYear.id, academicYear])).values(),
    ).sort((a, b) => {
        if (a.year !== b.year) return b.year - a.year;
        return b.semester - a.semester;
    });
}

const ENTIRE_YEAR_PREFIX = "year:";
const termIdSchema = z.string().cuid();

function parseEntireAcademicYear(value: string): number | undefined {
    const digits = value.slice(ENTIRE_YEAR_PREFIX.length);
    const year = Number(digits);
    return /^\d+$/.test(digits) && Number.isSafeInteger(year) ? year : undefined;
}

// Care routes can validate the URL shape before Student Detail checks record scope.
export function normalizeStudentDetailYearSelection(
    value: string | string[] | undefined,
): string | undefined {
    if (typeof value !== "string") return undefined;
    if (value.startsWith(ENTIRE_YEAR_PREFIX)) {
        const year = parseEntireAcademicYear(value);
        return year === undefined ? undefined : `${ENTIRE_YEAR_PREFIX}${year}`;
    }
    return termIdSchema.safeParse(value).success ? value : undefined;
}

export function resolveAcademicTermScope(
    academicYears: readonly AcademicYearFilterOption[],
    selectedYearId?: string,
): AcademicTermScope {
    if (!selectedYearId) return { kind: "all" };

    if (selectedYearId.startsWith(ENTIRE_YEAR_PREFIX)) {
        const year = parseEntireAcademicYear(selectedYearId);
        if (year === undefined || !academicYears.some((item) => item.year === year)) {
            return { kind: "invalid", value: selectedYearId };
        }

        const [firstSemester, secondSemester] = generateAcademicYearData(year);
        return {
            kind: "year",
            year,
            dateRange: {
                startDate: startOfBangkokDay(firstSemester.startDate),
                endDate: endOfBangkokDay(secondSemester.endDate),
            },
        };
    }

    const academicYear = academicYears.find((item) => item.id === selectedYearId);
    if (!academicYear) {
        return { kind: "invalid", value: selectedYearId };
    }

    return {
        kind: "term",
        academicYearId: academicYear.id,
        year: academicYear.year,
        semester: academicYear.semester,
        dateRange: {
            startDate: startOfBangkokDay(academicYear.startDate),
            endDate: endOfBangkokDay(academicYear.endDate),
        },
    };
}

export function toCareRecordAcademicTermFilter(
    scope: AcademicTermScope,
): CareRecordAcademicTermFilter {
    if (scope.kind === "year") {
        return { dateRange: scope.dateRange };
    }
    if (scope.kind === "term") {
        return {
            academicYearId: scope.academicYearId,
            dateRange: scope.dateRange,
        };
    }
    if (scope.kind === "invalid") {
        return { academicYearId: scope.value };
    }
    return {};
}

export function filterByAcademicTermScope<T extends ItemWithAcademicYear>(
    items: readonly T[],
    scope: AcademicTermScope,
): T[] {
    if (scope.kind === "all") return [...items];
    if (scope.kind === "invalid") return [];
    if (scope.kind === "year") {
        return items.filter((item) => item.academicYear?.year === scope.year);
    }
    return items.filter(
        (item) => item.academicYear?.id === scope.academicYearId,
    );
}

export function filterByAcademicYearSelection<T extends ItemWithAcademicYear>(
    items: readonly T[],
    selectedYearId?: string,
): T[] {
    const academicYears = items.flatMap((item) =>
        item.academicYear ? [item.academicYear] : [],
    );
    const scope = resolveAcademicTermScope(academicYears, selectedYearId);
    return filterByAcademicTermScope(items, scope);
}

export function filterByAssessmentRoundSelection<T extends ItemWithAssessmentRound>(
    items: readonly T[],
    selectedRound?: string,
): T[] {
    if (selectedRound !== "1" && selectedRound !== "2") {
        return [...items];
    }

    const assessmentRound = Number.parseInt(selectedRound, 10);
    return items.filter((item) => item.assessmentRound === assessmentRound);
}

export function resolveAcademicYearDateRange(
    academicYears: readonly AcademicYearFilterOption[],
    selectedYearId?: string,
): AcademicYearDateRange | null {
    const scope = resolveAcademicTermScope(academicYears, selectedYearId);
    if (scope.kind === "year" || scope.kind === "term") {
        return scope.dateRange;
    }
    return null;
}
