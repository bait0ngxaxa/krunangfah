import { RISK_LEVELS, isRiskLevel, type RiskLevel } from "@/lib/constants/risk-levels";
import type { TrendHistory, TrendHistoryPoint, TrendMode } from "./types";

/** The history view spans this many academic terms, newest last. */
export const TREND_HISTORY_TERM_COUNT = 6;

export interface TrendHistoryTerm {
    id: string;
    year: number;
    semester: number;
}

export interface TrendHistoryRow {
    academic_year_id: string;
    risk_level: string;
    count: bigint;
}

export function parseTrendMode(value: string | undefined): TrendMode {
    return value === "history" ? "history" : "selected-year";
}

/** One round per line: round 2 only when the round filter selects it. */
export function resolveTrendHistoryRound(assessmentRound: number | undefined): 1 | 2 {
    return assessmentRound === 2 ? 2 : 1;
}

function zeroCounts(): Record<RiskLevel, number> {
    return { blue: 0, green: 0, yellow: 0, orange: 0, red: 0 };
}

function toPoint(term: TrendHistoryTerm, counts: Record<RiskLevel, number>): TrendHistoryPoint {
    const n = Object.values(counts).reduce((sum, count) => sum + count, 0);
    // Unrounded: the chart rounds for display only, so shares still sum to 100.
    const shares = Object.fromEntries(
        Object.entries(counts).map(([level, count]) => [
            level,
            n > 0 ? (count * 100) / n : null,
        ]),
    ) as Record<RiskLevel, number | null>;
    return {
        period: `${term.semester}/${term.year}`,
        academicYear: term.year,
        semester: term.semester,
        n,
        counts,
        ...shares,
    };
}

/**
 * One point per given term, oldest first. A term without rows stays on the
 * axis with null shares; terms never come from the rows themselves.
 */
export function transformTrendHistory(
    rows: readonly TrendHistoryRow[],
    terms: readonly TrendHistoryTerm[],
): TrendHistoryPoint[] {
    const countsByTerm = new Map<string, Record<RiskLevel, number>>(
        terms.map((term) => [term.id, zeroCounts()]),
    );
    for (const row of rows) {
        const counts = countsByTerm.get(row.academic_year_id);
        if (counts && isRiskLevel(row.risk_level)) {
            counts[row.risk_level] += Number(row.count);
        }
    }
    return [...terms]
        .sort((left, right) => left.year - right.year || left.semester - right.semester)
        .map((term) => toPoint(term, countsByTerm.get(term.id) ?? zeroCounts()));
}

export function countTermsWithResults(history: TrendHistory): number {
    return history.points.filter((point) => point.n > 0).length;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTrendHistoryPoint(value: unknown): boolean {
    if (!isRecord(value) || !isRecord(value.counts)) return false;
    const counts = new Map(Object.entries(value.counts));
    const shares = new Map(Object.entries(value));
    return (
        typeof value.period === "string" &&
        typeof value.academicYear === "number" &&
        typeof value.semester === "number" &&
        typeof value.n === "number" &&
        RISK_LEVELS.every((level) => {
            const share = shares.get(level);
            return (
                typeof counts.get(level) === "number" &&
                (share === null || typeof share === "number")
            );
        })
    );
}

/** Cached-payload guard: null (default view) or a well-formed history. */
export function isTrendHistoryOrNull(value: unknown): boolean {
    if (value === null) return true;
    if (!isRecord(value)) return false;
    return (
        (value.round === 1 || value.round === 2) &&
        Array.isArray(value.points) &&
        value.points.every(isTrendHistoryPoint)
    );
}
