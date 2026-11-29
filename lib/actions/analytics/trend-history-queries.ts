import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { LATEST_PHQ_SQL_ORDER_BY } from "@/lib/utils/phq-result-selection";
import { buildCurrentStudentPopulationSql } from "@/lib/utils/student-population";
import {
    buildAcademicYearCondition,
    buildActiveStudentSchoolCondition,
    buildClassConditions,
    type AnalyticsClassScope,
} from "./query-conditions";
import {
    TREND_HISTORY_TERM_COUNT,
    resolveTrendHistoryRound,
    transformTrendHistory,
    type TrendHistoryRow,
    type TrendHistoryTerm,
} from "./trend-history";
import type { TrendHistory } from "./types";

/**
 * Latest result per student per term, counted by term and risk level, for
 * one round. Same ROW_NUMBER pattern as getTrendData.
 *
 * Population is decided per row: only the current term keeps the current
 * population rule; a past term counts every student screened then, including
 * students who have since left.
 *
 * A class filter means "the room in each term" (class at assessment), not
 * the same students followed across terms. A class teacher's scope stays the
 * student's current class, as everywhere else.
 */
export async function getTrendHistoryData(
    schoolId: string | undefined,
    classes: AnalyticsClassScope,
    termIds: readonly string[],
    round: 1 | 2,
): Promise<TrendHistoryRow[]> {
    const schoolCondition = buildActiveStudentSchoolCondition(schoolId, false);
    const populationCondition = Prisma.sql`
        AND (ay."isCurrent" = false OR (true ${buildCurrentStudentPopulationSql()}))
    `;

    return prisma.$queryRaw<TrendHistoryRow[]>`
        WITH ranked_per_term AS (
            SELECT
                pr."academicYearId" as academic_year_id,
                pr."riskLevel" as risk_level,
                ROW_NUMBER() OVER (
                    PARTITION BY pr."studentId", pr."academicYearId"
                    ORDER BY ${LATEST_PHQ_SQL_ORDER_BY}
                ) as rn
            FROM phq_results pr
            JOIN students s ON pr."studentId" = s.id
            JOIN schools sch ON s."schoolId" = sch.id
            JOIN academic_years ay ON pr."academicYearId" = ay.id
            ${schoolCondition}
              ${populationCondition}
              ${buildClassConditions(classes)}
              ${buildAcademicYearCondition(termIds)}
              AND pr."assessmentRound" = ${round}
        )
        SELECT
            academic_year_id,
            risk_level::text as risk_level,
            COUNT(*)::bigint as count
        FROM ranked_per_term
        WHERE rn = 1
        GROUP BY academic_year_id, risk_level
    `;
}

/** The most recent terms ending at the latest term of `academicYear`. */
async function getTrendHistoryTerms(
    academicYear: number,
): Promise<TrendHistoryTerm[]> {
    return prisma.academicYear.findMany({
        where: { year: { lte: academicYear } },
        orderBy: [{ year: "desc" }, { semester: "desc" }],
        take: TREND_HISTORY_TERM_COUNT,
        select: { id: true, year: true, semester: true },
    });
}

export async function fetchTrendHistory(
    schoolId: string | undefined,
    classes: AnalyticsClassScope,
    academicYear: number | undefined,
    assessmentRound: number | undefined,
): Promise<TrendHistory | null> {
    if (academicYear === undefined) return null;
    const round = resolveTrendHistoryRound(assessmentRound);
    const terms = await getTrendHistoryTerms(academicYear);
    if (terms.length === 0) return { round, points: [] };

    const rows = await getTrendHistoryData(
        schoolId,
        classes,
        terms.map((term) => term.id),
        round,
    );
    return { round, points: transformTrendHistory(rows, terms) };
}
