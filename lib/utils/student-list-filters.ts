import { z } from "zod";
import { isRiskLevel } from "@/lib/constants/risk-levels";
import { UNSCREENED_THIS_YEAR_PARAM } from "@/lib/constants/student-filters";
import { normalizeClassName } from "@/lib/utils/class-normalizer";

export const STUDENT_LIST_KEYS = [
    "school", "class", "page", "risk", "referred", "year", "round", "unscreened",
] as const;

export type StudentListParam = (typeof STUDENT_LIST_KEYS)[number];
export type StudentListSearchParams = Partial<Record<StudentListParam, string | string[]>>;

export interface NormalizedStudentFilters {
    class?: string;
    page: number;
    pageParam?: string;
    referred?: "true";
    risk?: string;
    school?: string;
    academicYearId?: string;
    assessmentRound?: number;
    unscreened?: "year";
}

function normalizeOptionalParam(value: string | string[] | undefined): string | undefined {
    const trimmed = typeof value === "string" ? value.trim() : undefined;
    if (!trimmed || trimmed.length > 100) {
        return undefined;
    }

    return trimmed;
}

function normalizePageParam(value: string | string[] | undefined): {
    page: number;
    pageParam?: string;
} {
    const page = typeof value === "string" ? Number(value) : NaN;
    if (!Number.isSafeInteger(page) || page < 1) {
        return { page: 1 };
    }

    return page > 1 ? { page, pageParam: String(page) } : { page: 1 };
}

function normalizeAcademicYearId(value: string | string[] | undefined): string | undefined {
    const trimmed = typeof value === "string" ? value.trim() : undefined;
    if (!trimmed) {
        return undefined;
    }

    const parsed = z.string().cuid().safeParse(trimmed);
    return parsed.success ? parsed.data : undefined;
}

function normalizeAssessmentRound(value: string | string[] | undefined): number | undefined {
    if (value !== "1" && value !== "2") {
        return undefined;
    }

    return Number(value);
}

export function normalizeStudentsFilters(filters: StudentListSearchParams): NormalizedStudentFilters {
    const page = normalizePageParam(filters.page);
    const classFilter = normalizeOptionalParam(filters.class);
    const risk =
        typeof filters.risk === "string" && isRiskLevel(filters.risk)
            ? filters.risk
            : undefined;
    const academicYearId = normalizeAcademicYearId(filters.year);
    // A selected term wins over `unscreened`, which is a default-view filter.
    const unscreened =
        !academicYearId && filters.unscreened === UNSCREENED_THIS_YEAR_PARAM
            ? UNSCREENED_THIS_YEAR_PARAM
            : undefined;

    return {
        class: classFilter ? normalizeClassName(classFilter) : undefined,
        page: page.page,
        pageParam: page.pageParam,
        referred: filters.referred === "true" ? "true" : undefined,
        risk,
        school: normalizeOptionalParam(filters.school),
        academicYearId,
        assessmentRound: normalizeAssessmentRound(filters.round),
        unscreened,
    };
}
