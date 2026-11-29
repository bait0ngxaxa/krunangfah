import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalyticsData } from "@/lib/actions/analytics/types";

const mocks = vi.hoisted(() => ({
    getAnalyticsSummary: vi.fn(),
    getSchools: vi.fn(),
    getSystemAnalyticsOverview: vi.fn(),
    redirect: vi.fn((path: string): never => {
        throw new Error(`REDIRECT:${path}`);
    }),
    requireAuth: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/session", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/lib/actions/dashboard.actions", () => ({
    getSchools: mocks.getSchools,
}));
vi.mock("@/lib/actions/analytics/main", () => ({
    getAnalyticsSummary: mocks.getAnalyticsSummary,
    getSystemAnalyticsOverview: mocks.getSystemAnalyticsOverview,
}));

import AnalyticsPage from "@/app/(protected)/analytics/page";

const TOO_LONG_WARNING = "ค่า class ใน URL ยาวเกินไป จึงไม่ใช้ค่านี้";

const DATA: AnalyticsData = {
    totalStudents: 30,
    studentsWithAssessment: 30,
    studentsWithoutAssessment: 0,
    screeningCoveragePercent: 100,
    coverageCountMismatches: [],
    coverageUncountedStudents: 0,
    selectedAcademicTermExists: true,
    riskLevelSummary: [],
    availableClasses: ["ม.1/1"],
    availableAcademicTerms: [{ id: "term-2569-1", year: 2569, semester: 1 }],
    selectableAcademicTerms: [{ id: "term-2569-1", year: 2569, semester: 1 }],
    availableRounds: [1],
    trendData: [],
    trendHistory: null,
    activityAnalyticsApplicable: false,
    activityAnalyticsRound: null,
    activityProgressByRisk: null,
    activityCompletionSummary: null,
    gradeRiskData: [],
    hospitalReferralsByGrade: [],
    totalReferrals: 0,
    legacyClassAttribution: false,
    currentAcademicYear: 2569,
    currentSemester: 1,
};

interface ContentProps {
    selectedClass: string;
    filterWarnings: string[];
}

async function renderWithClass(className: string): Promise<ContentProps> {
    const page = await AnalyticsPage({
        searchParams: Promise.resolve({ class: className }),
    });
    return page.props.children[1].props.children.props;
}

describe("Analytics page class URL value", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.requireAuth.mockResolvedValue({
            user: { role: "school_admin", isPrimary: true },
        });
        mocks.getAnalyticsSummary.mockResolvedValue({ status: "success", data: DATA });
    });

    it("ignores a 51-character class value and says so", async () => {
        const props = await renderWithClass("ก".repeat(51));

        expect(mocks.getAnalyticsSummary).toHaveBeenCalledWith(
            undefined,
            "all",
            undefined,
            undefined,
            undefined,
            "selected-year",
        );
        expect(props.selectedClass).toBe("all");
        expect(props.filterWarnings).toEqual([TOO_LONG_WARNING]);
    });

    it("keeps a 50-character class value as the filter", async () => {
        const className = "ก".repeat(50);
        const props = await renderWithClass(className);

        expect(mocks.getAnalyticsSummary.mock.calls[0]?.[0]).toBe(className);
        expect(props.selectedClass).toBe(className);
        expect(props.filterWarnings).not.toContain(TOO_LONG_WARNING);
    });
});
