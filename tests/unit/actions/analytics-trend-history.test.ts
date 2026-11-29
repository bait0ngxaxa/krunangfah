import { describe, expect, it } from "vitest";
import {
    isTrendHistoryOrNull,
    parseTrendMode,
    resolveTrendHistoryRound,
    transformTrendHistory,
    type TrendHistoryRow,
    type TrendHistoryTerm,
} from "@/lib/actions/analytics/trend-history";
import { createAnalyticsRedisKeyParts } from "@/lib/actions/analytics/redis-cache";
import { formatSharePercent } from "@/components/analytics/charts/TrendHistoryChart";

// Newest first, as read from academic_years.
const TERMS: TrendHistoryTerm[] = [
    { id: "t-2569-2", year: 2569, semester: 2 },
    { id: "t-2569-1", year: 2569, semester: 1 },
    { id: "t-2568-2", year: 2568, semester: 2 },
];

function row(termId: string, riskLevel: string, count: number): TrendHistoryRow {
    return { academic_year_id: termId, risk_level: riskLevel, count: BigInt(count) };
}

const LEVELS = ["blue", "green", "yellow", "orange", "red"] as const;

describe("transformTrendHistory", () => {
    it("orders points oldest first and labels them semester/year", () => {
        const points = transformTrendHistory([], TERMS);

        expect(points.map((point) => point.period)).toEqual(["2/2568", "1/2569", "2/2569"]);
    });

    it("keeps a term without results with null shares", () => {
        const points = transformTrendHistory([row("t-2569-2", "green", 4)], TERMS);
        const gap = points[0];

        expect(gap.n).toBe(0);
        for (const level of LEVELS) {
            expect(gap[level]).toBeNull();
            expect(gap.counts[level]).toBe(0);
        }
        expect(points[2].green).toBe(100);
    });

    it("computes shares that sum to 100 per point from integer counts", () => {
        const points = transformTrendHistory(
            [
                row("t-2569-1", "blue", 1),
                row("t-2569-1", "green", 1),
                row("t-2569-1", "red", 1),
            ],
            TERMS,
        );
        const point = points[1];
        const sum = LEVELS.reduce((total, level) => total + (point[level] ?? 0), 0);

        expect(point.n).toBe(3);
        expect(point.counts).toMatchObject({ blue: 1, green: 1, red: 1 });
        expect(sum).toBeCloseTo(100, 10);
    });

    it("stores exact shares and rounds only for display", () => {
        const [point] = transformTrendHistory(
            [row("t-2568-2", "yellow", 1), row("t-2568-2", "orange", 2)],
            TERMS,
        );

        expect(point.yellow).toBeCloseTo(100 / 3, 10);
        expect(point.yellow).not.toBe(33.3);
        expect(formatSharePercent(point.yellow)).toBe("33.3");
        expect(formatSharePercent(point.orange)).toBe("66.7");
        expect(formatSharePercent(null)).toBe("-");
    });

    it("never invents terms from rows outside the window", () => {
        const points = transformTrendHistory([row("t-2560-1", "red", 9)], TERMS);

        expect(points).toHaveLength(3);
        expect(points.every((point) => point.n === 0)).toBe(true);
    });
});

describe("trend mode and round", () => {
    it("accepts only history; anything else is the default view", () => {
        expect(parseTrendMode("history")).toBe("history");
        expect(parseTrendMode(undefined)).toBe("selected-year");
        expect(parseTrendMode("HISTORY")).toBe("selected-year");
    });

    it("uses round 1 unless round 2 is selected", () => {
        expect(resolveTrendHistoryRound(undefined)).toBe(1);
        expect(resolveTrendHistoryRound(1)).toBe(1);
        expect(resolveTrendHistoryRound(2)).toBe(2);
    });
});

describe("trend history cache payload", () => {
    it("accepts null and a well-formed history, rejects a malformed one", () => {
        const points = transformTrendHistory([row("t-2569-1", "green", 2)], TERMS);

        expect(isTrendHistoryOrNull(null)).toBe(true);
        expect(isTrendHistoryOrNull(JSON.parse(JSON.stringify({ round: 1, points })))).toBe(true);
        expect(isTrendHistoryOrNull(undefined)).toBe(false);
        expect(isTrendHistoryOrNull({ round: 3, points })).toBe(false);
        expect(isTrendHistoryOrNull({ round: 1, points: [{ period: "1/2569" }] })).toBe(false);
    });

    it("keys the history view apart from the default view", () => {
        const input = {
            role: "school_admin",
            schoolId: "school-1",
            targetClass: "",
            academicYearStr: "2569",
            semesterStr: "1",
            roundStr: "",
        };
        const history = createAnalyticsRedisKeyParts({ ...input, trendMode: "history" });
        const standard = createAnalyticsRedisKeyParts({ ...input, trendMode: "selected-year" });

        expect(history).toContain("trend-history-v1");
        expect(history).toContain("trend:history");
        expect(standard).toContain("trend:selected-year");
    });
});
