"use client";

import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
} from "recharts";
import type { TrendHistory, TrendHistoryPoint } from "@/lib/actions/analytics/types";
import { countTermsWithResults } from "@/lib/actions/analytics/trend-history";
import { RISK_CHART_CONFIG } from "@/lib/constants/risk-levels";

/** Display-only rounding; the stored shares stay exact. */
export function formatSharePercent(share: number | null): string {
    return share === null ? "-" : (Math.round(share * 10) / 10).toFixed(1);
}

function isTrendHistoryPoint(value: unknown): value is TrendHistoryPoint {
    return typeof value === "object" && value !== null && "counts" in value && "n" in value;
}

interface TooltipProps {
    active?: boolean;
    payload?: ReadonlyArray<{ payload?: unknown }>;
}

export function TrendHistoryTooltip({ active, payload }: TooltipProps) {
    const point = payload?.[0]?.payload;
    if (!active || !isTrendHistoryPoint(point)) return null;

    return (
        <div className="rounded-2xl border border-slate-300 bg-surface/95 p-3 text-xs shadow-md">
            <p className="mb-1.5 font-bold text-slate-700">เทอม: {point.period}</p>
            {point.n === 0 ? (
                <p className="text-muted-on-tint">ไม่มีผลคัดกรองในเทอมนี้</p>
            ) : (
                <>
                    <ul className="space-y-0.5">
                        {RISK_CHART_CONFIG.map((cfg) => (
                            <li key={cfg.key} style={{ color: cfg.color }}>
                                {`${cfg.label}: ${formatSharePercent(point[cfg.key])}% (${point.counts[cfg.key]} คน)`}
                            </li>
                        ))}
                    </ul>
                    <p className="mt-1.5 font-semibold text-body">
                        {`คัดกรองทั้งหมด ${point.n} คน`}
                    </p>
                </>
            )}
        </div>
    );
}

export function TrendHistoryChart({
    history,
    reduceMotion,
}: {
    history: TrendHistory;
    reduceMotion: boolean;
}) {
    const termsWithResults = countTermsWithResults(history);

    return (
        <>
            <p className="relative mb-1 text-center text-xs font-semibold text-muted-on-tint">
                {`ผลคัดกรองครั้งที่ ${history.round} ของแต่ละเทอม`}
            </p>
            {termsWithResults < 2 ? (
                <p className="relative mb-2 text-center text-xs text-muted-on-tint" role="note">
                    {`มีข้อมูลเพียง ${termsWithResults} เทอม`}
                </p>
            ) : null}
            <div role="img" aria-label="กราฟแนวโน้มระดับความเสี่ยงย้อนหลัง">
                <ResponsiveContainer width="100%" height={350} minWidth={0} minHeight={350}>
                    <LineChart
                        data={history.points}
                        margin={{ top: 5, right: 10, left: 0, bottom: 5 }}
                        tabIndex={-1}
                    >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis
                            dataKey="period"
                            label={{ value: "เทอม", position: "insideBottom", offset: -5, fill: "#9CA3AF", fontSize: 12 }}
                            tick={{ fill: "#6B7280", fontSize: 11 }}
                            axisLine={{ stroke: "#CBD5E1" }}
                        />
                        <YAxis
                            domain={[0, 100]}
                            label={{ value: "ร้อยละของนักเรียนที่คัดกรอง", angle: -90, position: "insideLeft", fill: "#9CA3AF", fontSize: 11 }}
                            tick={{ fill: "#6B7280", fontSize: 11 }}
                            axisLine={{ stroke: "#CBD5E1" }}
                            width={50}
                        />
                        <Tooltip content={<TrendHistoryTooltip />} />
                        {RISK_CHART_CONFIG.map((cfg) => (
                            <Line
                                key={cfg.key}
                                type="monotone"
                                dataKey={cfg.key}
                                stroke={cfg.color}
                                strokeWidth={3}
                                dot={{ r: 4, fill: cfg.color, strokeWidth: 2, stroke: "#fff" }}
                                activeDot={{ r: 6, stroke: cfg.color, strokeWidth: 0 }}
                                isAnimationActive={!reduceMotion}
                            />
                        ))}
                    </LineChart>
                </ResponsiveContainer>
            </div>
        </>
    );
}
