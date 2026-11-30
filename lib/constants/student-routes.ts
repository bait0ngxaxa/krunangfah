import { normalizeStudentDetailYearSelection } from "@/lib/utils/student-detail-filters";
import { buildStudentListReturnHref } from "@/lib/utils/student-list-return";

export const STUDENT_DETAIL_TABS = {
    phq: "phq-results",
    activities: "activities",
    homeVisits: "home-visits",
} as const;

export type CareSearchParams = Record<string, string | string[] | undefined>;

export interface CareReturnContext {
    list?: string;
    school?: string;
    class?: string;
    year?: string;
    round?: string;
    tab?: (typeof STUDENT_DETAIL_TABS)[keyof typeof STUDENT_DETAIL_TABS];
    phqPage?: string;
    counselingPage?: string;
    homeVisitPage?: string;
}

function detailPage(value: string | string[] | undefined): string | undefined {
    return typeof value === "string" && /^[1-9][0-9]*$/.test(value) &&
        Number.isSafeInteger(Number(value)) ? value : undefined;
}

export function readCareReturnContext(raw: CareSearchParams): CareReturnContext {
    const year = normalizeStudentDetailYearSelection(raw.year);
    // Student Detail clears the round along with an invalid year selection.
    const invalidYear = raw.year !== undefined && raw.year !== "" && year === undefined;
    const tab = Object.values(STUDENT_DETAIL_TABS).find((value) => value === raw.tab);
    const listReturn = new URLSearchParams(buildStudentListReturnHref(raw).split("?")[1]);

    return {
        list: raw.list === undefined ? undefined : listReturn.toString(),
        school: raw.list === undefined ? listReturn.get("school") ?? undefined : undefined,
        class: raw.list === undefined ? listReturn.get("class") ?? undefined : undefined,
        year,
        round: !invalidYear && (raw.round === "1" || raw.round === "2") ? raw.round : undefined,
        tab,
        phqPage: detailPage(raw.phqPage),
        counselingPage: detailPage(raw.counselingPage),
        homeVisitPage: detailPage(raw.homeVisitPage),
    };
}

type RouteQueryValue = string | number | null | undefined;

function buildRouteWithQuery(
    path: string,
    query: Record<string, RouteQueryValue>,
): string {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
        if (value === null || value === undefined) {
            continue;
        }
        params.set(key, String(value));
    }

    const queryString = params.toString();
    return queryString ? `${path}?${queryString}` : path;
}

export function studentRoute(studentId: string, context?: CareReturnContext): string {
    return buildRouteWithQuery(`/students/${encodeURIComponent(studentId)}`, { ...context });
}

export function studentHelpRoute(studentId: string, context?: CareReturnContext): string {
    return buildRouteWithQuery(`${studentRoute(studentId)}/help`, { ...context });
}

export function studentHelpConversationRoute(
    studentId: string,
    phqResultId?: string,
    context?: CareReturnContext,
): string {
    return buildRouteWithQuery(`${studentHelpRoute(studentId)}/conversation`, {
        ...context,
        phqResultId: phqResultId || undefined,
    });
}

export function studentHelpGuidelinesRoute(
    studentId: string,
    phqResultId?: string,
    context?: CareReturnContext,
): string {
    return buildRouteWithQuery(`${studentHelpRoute(studentId)}/guidelines`, {
        ...context,
        phqResultId: phqResultId || undefined,
    });
}

export function studentHelpStartRoute(
    studentId: string,
    phqResultId?: string,
    context?: CareReturnContext,
): string {
    return buildRouteWithQuery(`${studentHelpRoute(studentId)}/start`, {
        ...context,
        phqResultId: phqResultId || undefined,
    });
}

export function studentHelpAssessmentRoute(
    studentId: string,
    activity: number,
    phqResultId?: string,
    context?: CareReturnContext,
): string {
    return buildRouteWithQuery(`${studentHelpStartRoute(studentId)}/assessment`, {
        ...context,
        activity,
        phqResultId: phqResultId || undefined,
    });
}

export function studentHelpEncouragementRoute(
    studentId: string,
    activity: number,
    options?: {
        phqResultId?: string;
        type?: "internal" | "external";
    },
    context?: CareReturnContext,
): string {
    return buildRouteWithQuery(`${studentHelpStartRoute(studentId)}/encouragement`, {
        ...context,
        activity,
        phqResultId: options?.phqResultId || undefined,
        type: options?.type,
    });
}

