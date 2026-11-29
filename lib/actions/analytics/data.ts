import { prisma } from "@/lib/database/prisma";
import {
    getCombinedAnalytics,
    getTrendData,
    getActivityProgressByRisk,
    getActivityCompletionSummary,
    type AnalyticsClassScope,
} from "./queries";
import {
    getAvailableAcademicTerms,
    getAvailableClassNames,
    getAvailableRounds,
    hasLegacyClassAttribution,
} from "./filter-options";
import {
    transformRiskLevelCounts,
    transformTrendData,
    transformGradeRiskData,
    transformActivityProgress,
    transformHospitalReferrals,
} from "./transforms";
import { buildCoverageFields } from "./coverage";
import { getExpectedClassCounts } from "./expected-counts";
import { fetchTrendHistory } from "./trend-history-queries";
import { ensureSchoolClassTermsForAcademicYear } from "@/lib/services/school-class-term-service";
import { canGenerateActivitiesForAssessmentRound } from "@/lib/actions/activity/constants";
import { ACTIVITY_ANALYTICS_ROUND } from "./constants";

import type { AcademicTermOption, AnalyticsData, TrendMode } from "./types";

export { getExpectedStudentCount } from "./expected-counts";

function mergeAcademicTermOptions(
    terms: readonly AcademicTermOption[],
): AcademicTermOption[] {
    const uniqueTerms = new Map(terms.map(({ id, year, semester }) => [
        id, { id, year, semester },
    ]));
    return [...uniqueTerms.values()].sort(
        (left, right) => right.year - left.year || right.semester - left.semester,
    );
}

export async function fetchAnalyticsData(
    schoolId: string | undefined,
    targetClass: string,
    role: string,
    academicYearStr: string,
    semesterStr: string,
    roundStr: string,
    trendMode: TrendMode = "selected-year",
): Promise<AnalyticsData> {
    const selectedClass = targetClass || undefined;
    // A class teacher's class is visibility (current class), never a report
    // filter; only admins choose a report class.
    const classes: AnalyticsClassScope = role === "class_teacher"
        ? { scopeClass: selectedClass }
        : { classFilter: selectedClass };
    const academicYear = academicYearStr ? parseInt(academicYearStr, 10) : undefined;
    const semester = semesterStr ? parseInt(semesterStr, 10) : undefined;
    const assessmentRound = roundStr ? parseInt(roundStr, 10) : undefined;
    // "all" is a screening scope, not an assessment round. Activity ownership
    // remains Round 1 unless the user explicitly selects terminal Round 2.
    const activityAnalyticsApplicable =
        assessmentRound === undefined ||
        canGenerateActivitiesForAssessmentRound(assessmentRound);
    const activityAnalyticsRound = activityAnalyticsApplicable
        ? ACTIVITY_ANALYTICS_ROUND
        : null;

    // Runs inside unstable_cache, which must not run the lifecycle (it may
    // invalidate caches). Callers resolve the current term first.
    if (academicYear === undefined && semester === undefined) {
        throw new Error(
            "fetchAnalyticsData requires an explicit academic year or semester",
        );
    }

    const showClassFilter = role === "school_admin" || role === "system_admin";
    const selectedAcademicYears = academicYear !== undefined
        ? await prisma.academicYear.findMany({
              where: {
                  year: academicYear,
                  ...(semester !== undefined ? { semester } : {}),
              },
              select: { id: true, year: true, semester: true, isCurrent: true },
          })
        : undefined;
    const academicYearIds = selectedAcademicYears?.map((term) => term.id);
    const selectedAcademicTermExists = (academicYearIds?.length ?? 0) > 0;
    const singleTerm = selectedAcademicYears?.length === 1
        ? selectedAcademicYears[0]
        : undefined;
    const currentPopulationOnly =
        selectedAcademicYears?.length === 1 &&
        selectedAcademicYears[0].isCurrent;

    const selectedCurrentTerm = selectedAcademicYears?.find(
        (term) => term.isCurrent,
    );
    if (schoolId && selectedCurrentTerm) {
        await ensureSchoolClassTermsForAcademicYear(
            schoolId,
            selectedCurrentTerm.id,
        );
    }

    const activityDataPromise = activityAnalyticsRound === ACTIVITY_ANALYTICS_ROUND
        ? Promise.all([
              getActivityProgressByRisk(
                  schoolId,
                  classes,
                  academicYearIds,
                  activityAnalyticsRound,
                  currentPopulationOnly,
              ),
              getActivityCompletionSummary(
                  schoolId,
                  classes,
                  academicYearIds,
                  activityAnalyticsRound,
                  currentPopulationOnly,
              ),
          ])
        : Promise.resolve(null);

    const [
        expectedClassCounts,
        availableClasses,
        availableAcademicTermsRaw,
        combinedData,
        trendDataRaw,
        activityData,
        availableRounds,
        legacyClassAttribution,
        currentAcademicTerm,
        trendHistory,
    ] = await Promise.all([
        getExpectedClassCounts(schoolId, selectedClass, academicYearIds),
        showClassFilter
            ? getAvailableClassNames(schoolId, selectedAcademicYears)
            : Promise.resolve([]),
        getAvailableAcademicTerms(schoolId, classes),
        getCombinedAnalytics(
            schoolId,
            classes,
            academicYearIds,
            assessmentRound,
            currentPopulationOnly,
        ),
        getTrendData(
            schoolId,
            classes,
            academicYearIds,
            assessmentRound,
            currentPopulationOnly,
        ),
        activityDataPromise,
        getAvailableRounds(schoolId, classes, { academicYear, semester }),
        hasLegacyClassAttribution({
            schoolId,
            isClassTeacherView: classes.scopeClass !== undefined,
            singleTerm,
            assessmentRound,
        }),
        selectedCurrentTerm ??
            prisma.academicYear.findFirst({
                where: { isCurrent: true },
                select: { id: true, year: true, semester: true },
            }),
        // The cross-term query runs only for the history view.
        trendMode === "history"
            ? fetchTrendHistory(schoolId, classes, academicYear, assessmentRound)
            : Promise.resolve(null),
    ]);

    const availableAcademicTerms = availableAcademicTermsRaw.map((term) => ({
        id: term.id,
        year: term.year,
        semester: term.semester,
    }));

    const {
        riskLevelCounts: riskLevelCountsRaw,
        gradeRiskData: gradeRiskDataRaw,
        hospitalReferrals: hospitalReferralsRaw,
        assessedByClass,
    } = combinedData;

    const studentsWithAssessment = riskLevelCountsRaw.reduce(
        (sum, r) => sum + Number(r.count),
        0,
    );
    const coverageFields = buildCoverageFields(
        expectedClassCounts,
        assessedByClass,
        academicYearIds?.length === 1,
    );
    const totalReferrals = riskLevelCountsRaw.reduce(
        (sum, r) => sum + Number(r.referral_count),
        0,
    );

    const riskLevelSummary = transformRiskLevelCounts(
        riskLevelCountsRaw,
        studentsWithAssessment,
    );
    const trendData = transformTrendData(trendDataRaw);
    const gradeRiskData = transformGradeRiskData(gradeRiskDataRaw);
    const activityProgressByRisk = activityData
        ? transformActivityProgress(activityData[0])
        : null;
    const activityCompletionSummary = activityData
        ? {
              notStartedStudents: Number(
                  activityData[1].not_started_students,
              ),
              inProgressStudents: Number(activityData[1].in_progress_students),
              completedStudents: Number(activityData[1].completed_students),
              requiringActivityStudents: Number(
                  activityData[1].requiring_activity_students,
              ),
              notRequiringActivityStudents: Number(
                  activityData[1].not_requiring_activity_students,
              ),
          }
        : null;
    const hospitalReferralsByGrade =
        transformHospitalReferrals(hospitalReferralsRaw);

    return {
        ...coverageFields,
        riskLevelSummary,
        studentsWithAssessment,
        selectedAcademicTermExists,
        availableClasses,
        availableAcademicTerms,
        selectableAcademicTerms: mergeAcademicTermOptions([
            ...availableAcademicTerms,
            ...(selectedAcademicYears ?? []),
            ...(currentAcademicTerm ? [currentAcademicTerm] : []),
        ]),
        availableRounds,
        currentClass: selectedClass,
        currentAcademicYear: academicYear,
        currentSemester: semester,
        currentRound: assessmentRound,
        trendData,
        trendHistory,
        activityAnalyticsApplicable,
        activityAnalyticsRound,
        activityProgressByRisk,
        activityCompletionSummary,
        gradeRiskData,
        hospitalReferralsByGrade,
        totalReferrals,
        legacyClassAttribution,
    };
}
