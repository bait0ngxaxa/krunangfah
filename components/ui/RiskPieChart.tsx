"use client";

import { useMemo, memo } from "react";
import { Inbox } from "lucide-react";
import {
    PieChart,
    Pie,
    Cell,
    ResponsiveContainer,
    Tooltip,
    type PieLabelRenderProps,
} from "recharts";
import { usePrefersReducedMotion } from "@/components/analytics/usePrefersReducedMotion";

export interface RiskPieChartDataItem {
    name: string;
    value: number;
    color: string;
}

export interface RiskPieChartProps {
    data: RiskPieChartDataItem[];
    title?: string;
    height?: number;
    outerRadius?: number;
    mobileOuterRadius?: number;
    showPercentageInLegend?: boolean;
}

interface PieChartBodyProps {
    chartData: RiskPieChartDataItem[];
    height: number;
    outerRadius: number;
    compactLabels: boolean;
    chartLabel: string;
    reduceMotion: boolean;
}

// Constants outside component to avoid re-creation
const RADIAN = Math.PI / 180;

const TOOLTIP_STYLE = {
    backgroundColor: "rgba(255, 255, 255, 0.95)",
    borderRadius: "1rem",
    border: "1px solid #CBD5E1",
    boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1)",
    padding: "12px",
};

const TOOLTIP_ITEM_STYLE = { color: "#4B5563", fontWeight: 500 };

function renderOuterLabel(
    props: PieLabelRenderProps,
    compact = false,
): React.ReactElement | null {
    const { cx, cy, midAngle, outerRadius, percent, name, fill } = props;

    if (
        percent === null ||
        percent === undefined ||
        percent === 0 ||
        midAngle === null ||
        midAngle === undefined ||
        typeof cx !== "number" ||
        typeof cy !== "number" ||
        typeof outerRadius !== "number"
    ) {
        return null;
    }

    const sin = Math.sin(-midAngle * RADIAN);
    const cos = Math.cos(-midAngle * RADIAN);

    // Point on the edge of the pie
    const edgeX = cx + outerRadius * cos;
    const edgeY = cy + outerRadius * sin;

    const radialGap = compact ? 10 : 14;
    const horizontalGap = compact ? 14 : 20;
    const textGap = compact ? 3 : 4;
    const labelName =
        typeof name === "string" || typeof name === "number" ? name : "";

    const elbowX = cx + (outerRadius + radialGap) * cos;
    const elbowY = cy + (outerRadius + radialGap) * sin;

    const isRight = cos >= 0;
    const lineEndX = elbowX + (isRight ? horizontalGap : -horizontalGap);

    const percentText = `${(percent * 100).toFixed(0)}%`;
    const labelText =
        compact || labelName === "" ? percentText : `${labelName} ${percentText}`;

    return (
        <g>
            <polyline
                points={`${edgeX},${edgeY} ${elbowX},${elbowY} ${lineEndX},${elbowY}`}
                fill="none"
                stroke={fill}
                strokeWidth={1.5}
                strokeOpacity={0.6}
                aria-hidden="true"
            />
            <circle cx={edgeX} cy={edgeY} r={2.5} fill={fill} aria-hidden="true" />
            <text
                x={lineEndX + (isRight ? textGap : -textGap)}
                y={elbowY}
                fill="#374151"
                textAnchor={isRight ? "start" : "end"}
                dominantBaseline="central"
                fontSize={compact ? 12 : 13}
                fontWeight="600"
            >
                {labelText}
            </text>
        </g>
    );
}

function PieChartBody({
    chartData,
    height,
    outerRadius,
    compactLabels,
    chartLabel,
    reduceMotion,
}: PieChartBodyProps): React.ReactElement {
    return (
        <ResponsiveContainer width="100%" height={height} minWidth={0} minHeight={height}>
            <PieChart tabIndex={-1} role="img" aria-label={chartLabel}>
                <Pie
                    data={chartData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={(props) => renderOuterLabel(props, compactLabels)}
                    outerRadius={outerRadius}
                    fill="#8884d8"
                    dataKey="value"
                    animationBegin={0}
                    animationDuration={800}
                    animationEasing="ease-out"
                    isAnimationActive={!reduceMotion}
                >
                    {chartData.map((entry) => (
                        <Cell
                            key={`cell-${entry.name}`}
                            fill={entry.color}
                            stroke="white"
                            strokeWidth={2}
                        />
                    ))}
                </Pie>
                <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    itemStyle={TOOLTIP_ITEM_STYLE}
                    formatter={formatTooltipValue}
                />
            </PieChart>
        </ResponsiveContainer>
    );
}

// Memoized legend component
const CustomLegend = memo(function CustomLegend({
    data,
    total,
    showPercentage,
}: {
    data: RiskPieChartDataItem[];
    total: number;
    showPercentage: boolean;
}) {
    return (
        <div className="flex flex-wrap justify-center gap-2 sm:gap-3 pt-4 px-2 animate-[fadeIn_0.5s_ease-out_0.6s_both]">
            {data.map((item) => (
                <div
                    key={item.name}
                    className="flex items-center gap-1.5 text-xs sm:text-sm"
                >
                    <div
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                    />
                    <span className="text-gray-700">
                        {item.name}: {item.value} คน
                        {showPercentage &&
                            total > 0 &&
                            ` (${((item.value / total) * 100).toFixed(0)}%)`}
                    </span>
                </div>
            ))}
        </div>
    );
});

function formatTooltipValue(value: unknown): [string, string] {
    const numValue = typeof value === "number" ? value : 0;
    return [`${numValue} คน`, "จำนวน"];
}

function RiskPieChartComponent({
    data,
    title,
    height = 300,
    outerRadius = 100,
    mobileOuterRadius = 78,
    showPercentageInLegend = false,
}: RiskPieChartProps): React.ReactElement {
    const reduceMotion = usePrefersReducedMotion();
    const chartData = useMemo(
        () => data.filter((item) => item.value > 0),
        [data],
    );

    const total = useMemo(
        () => data.reduce((sum, item) => sum + item.value, 0),
        [data],
    );
    const mobileHeight = Math.max(240, Math.min(height, 300));

    if (chartData.length === 0) {
        return (
            <div className="relative overflow-hidden rounded-3xl border border-gray-200/80 bg-linear-to-br from-white via-slate-50/60 to-emerald-50/40 p-8 shadow-[0_16px_35px_-22px_rgba(15,23,42,0.45)]">
                <div className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full bg-emerald-200/35 glow-blob-k138" />
                <div className="pointer-events-none absolute -bottom-20 -left-16 h-48 w-48 rounded-full bg-cyan-200/25 glow-blob-k150" />
                {title && (
                    <h2 className="relative mb-4 text-center text-lg font-bold text-slate-800 sm:text-xl">
                        {title}
                    </h2>
                )}
                <div className="relative flex flex-col items-center gap-3 text-gray-400">
                    <div className="relative w-16 h-16">
                        <div className="absolute inset-0 rounded-full bg-emerald-300/35 blur-lg" />
                        <div className="relative flex h-full w-full items-center justify-center rounded-full bg-white/85 ring-1 ring-gray-200/70">
                            <Inbox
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
        <div
            className="relative overflow-hidden rounded-3xl border border-gray-200/80 bg-linear-to-br from-white via-slate-50/60 to-emerald-50/40 p-4 pb-6 shadow-[0_16px_35px_-22px_rgba(15,23,42,0.45)] sm:p-6 sm:pb-8"
        >
            <div className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full bg-emerald-200/35 glow-blob-k138" />
            <div className="pointer-events-none absolute -bottom-20 -left-16 h-48 w-48 rounded-full bg-cyan-200/25 glow-blob-k150" />
            {title && (
                <h2 className="relative mb-4 text-center text-lg font-bold text-slate-800 sm:mb-6 sm:text-xl">
                    {title}
                </h2>
            )}
            <div className="sm:hidden">
                <PieChartBody
                    chartData={chartData}
                    height={mobileHeight}
                    outerRadius={Math.min(outerRadius, mobileOuterRadius)}
                    compactLabels
                    chartLabel={title ?? "แผนภูมิวงกลมระดับความเสี่ยง"}
                    reduceMotion={reduceMotion}
                />
            </div>
            <div className="hidden sm:block">
                <PieChartBody
                    chartData={chartData}
                    height={height}
                    outerRadius={outerRadius}
                    compactLabels={false}
                    chartLabel={title ?? "แผนภูมิวงกลมระดับความเสี่ยง"}
                    reduceMotion={reduceMotion}
                />
            </div>
            <CustomLegend
                data={chartData}
                total={total}
                showPercentage={showPercentageInLegend}
            />
        </div>
    );
}

export const RiskPieChart = memo(RiskPieChartComponent);
RiskPieChart.displayName = "RiskPieChart";
