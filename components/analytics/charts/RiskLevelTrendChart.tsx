"use client";

import { TrendingUp } from "lucide-react";
import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
} from "recharts";
import type {
    TrendDataPoint,
    TrendHistory,
    TrendMode,
} from "@/lib/actions/analytics/types";
import { countTermsWithResults } from "@/lib/actions/analytics/trend-history";
import { RISK_CHART_CONFIG } from "@/lib/constants/risk-levels";
import { usePrefersReducedMotion } from "../usePrefersReducedMotion";
import { TrendHistoryChart } from "./TrendHistoryChart";
import { TrendModeToggle } from "./TrendModeToggle";

interface RiskLevelTrendChartProps {
    trendData: TrendDataPoint[];
    trendMode?: TrendMode;
    /** Present only in history mode. */
    trendHistory?: TrendHistory | null;
}

// Custom legend component (declared outside to avoid re-creation during render)
function CustomLegend() {
    return (
        <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 px-1 pb-3 sm:gap-y-3 sm:px-0">
            {RISK_CHART_CONFIG.map((level) => (
                <div
                    key={level.key}
                    className="flex items-center gap-2 text-xs sm:text-sm"
                >
                    <div
                        className="w-3 h-3 rounded-sm"
                        style={{ backgroundColor: level.color }}
                        aria-hidden="true"
                    />
                    <span className="text-gray-700">{level.label}</span>
                </div>
            ))}
        </div>
    );
}

export function RiskLevelTrendChart({
    trendData,
    trendMode = "selected-year",
    trendHistory = null,
}: RiskLevelTrendChartProps) {
    const reduceMotion = usePrefersReducedMotion();
    const isHistory = trendMode === "history";
    const hasData = isHistory
        ? trendHistory !== null && countTermsWithResults(trendHistory) > 0
        : trendData.length > 0;

    if (!hasData) {
        return (
            <div className="relative overflow-hidden rounded-3xl border border-gray-200/80 bg-linear-to-br from-white via-slate-50/60 to-emerald-50/40 p-8 shadow-[0_16px_35px_-22px_rgba(15,23,42,0.45)]">
                <div className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full bg-emerald-200/35 glow-blob-k138" />
                <div className="pointer-events-none absolute -bottom-20 -left-16 h-48 w-48 rounded-full bg-cyan-200/25 glow-blob-k150" />

                <h2 className="relative mb-4 text-center text-xl font-bold text-slate-800">
                    กราฟแนวโน้มระดับความเสี่ยง
                </h2>
                <div className="relative mb-4">
                    <TrendModeToggle mode={trendMode} />
                </div>
                <div className="relative flex flex-col items-center gap-3 text-gray-400">
                    <div className="relative w-16 h-16">
                        <div className="absolute inset-0 rounded-full bg-emerald-300/35 blur-lg" />
                        <div className="relative flex h-full w-full items-center justify-center rounded-full bg-white/85 ring-1 ring-gray-200/70">
                            <TrendingUp
                                className="w-8 h-8 text-gray-400"
                                aria-hidden="true"
                            />
                        </div>
                    </div>
                    <span>ยังไม่มีข้อมูลการคัดกรอง</span>
                </div>
            </div>
        );
    }

    return (
        <div className="relative overflow-hidden rounded-3xl border border-gray-200/80 bg-linear-to-br from-white via-slate-50/60 to-emerald-50/40 px-2 py-4 shadow-[0_16px_35px_-22px_rgba(15,23,42,0.45)] sm:p-6">
            <div className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full bg-emerald-200/35 glow-blob-k138" />
            <div className="pointer-events-none absolute -bottom-20 -left-16 h-48 w-48 rounded-full bg-cyan-200/25 glow-blob-k150" />

            <h2 className="relative mb-3 text-center text-lg font-bold text-slate-800 sm:text-xl">
                กราฟแนวโน้มระดับความเสี่ยง
            </h2>
            <div className="relative mb-4 sm:mb-6">
                <TrendModeToggle mode={trendMode} />
            </div>
            <CustomLegend />
            {isHistory && trendHistory ? (
                <TrendHistoryChart history={trendHistory} reduceMotion={reduceMotion} />
            ) : (
                <div role="img" aria-label="กราฟแนวโน้มระดับความเสี่ยง">
                    <ResponsiveContainer width="100%" height={350} minWidth={0} minHeight={350}>
                    <LineChart
                        data={trendData}
                        margin={{ top: 5, right: 10, left: 0, bottom: 5 }}
                        tabIndex={-1}
                    >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis
                            dataKey="period"
                            label={{
                                value: "เทอม",
                                position: "insideBottom",
                                offset: -5,
                                fill: "#9CA3AF",
                                fontSize: 12,
                            }}
                            tick={{ fill: "#6B7280", fontSize: 11 }}
                            axisLine={{ stroke: "#CBD5E1" }}
                        />
                        <YAxis
                            label={{
                                value: "จำนวนนักเรียน (คน)",
                                angle: -90,
                                position: "insideLeft",
                                fill: "#9CA3AF",
                                fontSize: 11,
                            }}
                            tick={{ fill: "#6B7280", fontSize: 11 }}
                            axisLine={{ stroke: "#CBD5E1" }}
                            width={50}
                        />
                        <Tooltip
                            contentStyle={{
                                backgroundColor: "rgba(255, 255, 255, 0.95)",
                                borderRadius: "1rem",
                                border: "1px solid #CBD5E1",
                                boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1)",
                                padding: "12px",
                            }}
                            formatter={(value: unknown) => {
                                const numValue =
                                    typeof value === "number" ? value : 0;
                                return [`${numValue} คน`, ""];
                            }}
                            labelFormatter={(label: unknown) => {
                                const strLabel =
                                    typeof label === "string" ? label : "";
                                return `เทอม: ${strLabel}`;
                            }}
                        />
                        {RISK_CHART_CONFIG.map((cfg) => (
                            <Line
                                key={cfg.key}
                                type="monotone"
                                dataKey={cfg.key}
                                stroke={cfg.color}
                                strokeWidth={3}
                                dot={{
                                    r: 4,
                                    fill: cfg.color,
                                    strokeWidth: 2,
                                    stroke: "#fff",
                                }}
                                activeDot={{
                                    r: 6,
                                    stroke: cfg.color,
                                    strokeWidth: 0,
                                }}
                                isAnimationActive={!reduceMotion}
                            />
                        ))}
                    </LineChart>
                    </ResponsiveContainer>
                </div>
            )}
        </div>
    );
}
