import { UNSCREENED_THIS_YEAR_PARAM } from "@/lib/constants/student-filters";
import { buildStudentFilterUrl } from "./student-filter-url";
import {
    normalizeStudentsFilters,
    STUDENT_LIST_KEYS,
    type StudentListSearchParams,
} from "./student-list-filters";

const LIST_ROUTE = "/students";
const LEGACY_KEYS = ["school", "class", "year", "round"] as const;
const invalidText = /[\p{Cc}\uFFFD]/u;
const listKeys: ReadonlySet<string> = new Set(STUDENT_LIST_KEYS);

export interface StudentListLinkFilters {
    schoolId?: string;
    className?: string;
    riskLevel?: string;
    referredOnly?: string;
    academicYearId?: string;
    assessmentRound?: number;
    unscreened?: string;
}

function buildListParams(
    filters: StudentListLinkFilters | undefined,
    page: number,
): URLSearchParams {
    const params = new URLSearchParams();
    if (filters?.schoolId) params.set("school", filters.schoolId);
    if (filters?.className && filters.className !== "all") {
        params.set("class", filters.className);
    }
    if (filters?.riskLevel && filters.riskLevel !== "all") {
        params.set("risk", filters.riskLevel);
    }
    if (filters?.referredOnly === "true") params.set("referred", "true");
    if (filters?.academicYearId) params.set("year", filters.academicYearId);
    if (filters?.assessmentRound) params.set("round", String(filters.assessmentRound));
    if (filters?.unscreened && !filters.academicYearId) {
        params.set("unscreened", UNSCREENED_THIS_YEAR_PARAM);
    }
    if (page > 1) params.set("page", String(page));
    return params;
}

function listHref(params: URLSearchParams): string {
    return params.size ? `${LIST_ROUTE}?${params}` : LIST_ROUTE;
}

export function buildStudentListHref(
    filters: StudentListLinkFilters | undefined,
    page: number,
): string {
    return listHref(buildListParams(filters, page));
}

export function buildStudentDetailListQuery(
    filters: StudentListLinkFilters | undefined,
    page: number,
): string {
    const list = buildListParams(filters, page);
    const detail = new URLSearchParams();
    for (const key of LEGACY_KEYS) {
        const value = list.get(key);
        if (value) detail.set(key, value);
    }
    // An empty snapshot still distinguishes list entry from a legacy detail link.
    detail.set("list", list.toString());
    return `?${detail}`;
}

type DetailReturnParams = Pick<StudentListSearchParams, (typeof LEGACY_KEYS)[number]> & {
    list?: string | string[];
};

function legacyValue(value: string | string[] | undefined): string | undefined {
    return typeof value === "string" && !invalidText.test(value) ? value || undefined : undefined;
}

export function buildStudentListReturnHref(filters: DetailReturnParams): string {
    if (filters.list === undefined) {
        return buildStudentFilterUrl(LIST_ROUTE, {
            school: legacyValue(filters.school),
            class: legacyValue(filters.class),
            year: legacyValue(filters.year),
            round: filters.round === "1" || filters.round === "2" ? filters.round : undefined,
        }, []);
    }

    if (typeof filters.list !== "string" || /%(?![\da-f]{2})/iu.test(filters.list)) {
        return LIST_ROUTE;
    }
    const snapshot = new URLSearchParams(filters.list);
    const seen = new Set<string>();
    for (const [key, value] of snapshot) {
        if (!listKeys.has(key) || seen.has(key) || invalidText.test(value)) {
            return LIST_ROUTE;
        }
        seen.add(key);
    }

    const list = normalizeStudentsFilters(Object.fromEntries(snapshot));
    const hasRoundWithoutTerm = snapshot.has("round") && !list.academicYearId;
    return buildStudentListHref({
        schoolId: list.school,
        className: list.class,
        riskLevel: list.risk,
        referredOnly: list.referred,
        academicYearId: list.academicYearId,
        assessmentRound: list.academicYearId ? list.assessmentRound : undefined,
        unscreened: list.unscreened,
    }, hasRoundWithoutTerm ? 1 : list.page);
}
