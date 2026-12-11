import { BrandIcon } from "@/components/ui/BrandIcon";
import { TrendingUp } from "lucide-react";

import { RiskPieChart } from "@/components/ui/RiskPieChart";
import type { RiskPieChartDataItem } from "@/components/ui/RiskPieChart";
import type { Tab } from "@/components/ui/Tabs";
import type { AnalyticsData, TrendMode } from "@/lib/actions/analytics/types";
import {
    getClassScopeLabel,
    normalizeGradeRiskData,
    normalizeTrendData,
} from "./utils";
import { RiskLevelByGradeChart } from "./charts/RiskLevelByGradeChart";
import { RiskLevelTrendChart } from "./charts/RiskLevelTrendChart";
import { ActivitySummaryTable } from "./tables/ActivitySummaryTable";
import { HospitalReferralTable } from "./tables/HospitalReferralTable";
import { PhqSummaryTable } from "./tables/PhqSummaryTable";

interface AnalyticsTabContentProps {
    data: AnalyticsData;
    pieChartData: RiskPieChartDataItem[];
    pieChartTitle: string;
    showAdminTables: boolean;
    userRole?: string;
    selectedClass: string;
    trendMode?: TrendMode;
}

export function buildAnalyticsTabs({
    data,
    pieChartData,
    pieChartTitle,
    showAdminTables,
    userRole,
    selectedClass,
    trendMode = "selected-year",
}: AnalyticsTabContentProps): Tab[] {
    const isClassTeacher = userRole === "class_teacher";
    const safeTrendData = normalizeTrendData(data.trendData);
    const safeGradeRiskData = normalizeGradeRiskData(data.gradeRiskData);
    const classScopeLabel = getClassScopeLabel(selectedClass, userRole);
    const tabs: Tab[] = [
        {
            id: "summary",
            label: (
                <span className="flex items-center gap-1.5">
                    <BrandIcon name="analytics" variant="compact" size={16} /> ภาพรวม
                </span>
            ),
            content: (
                <>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <PhqSummaryTable
                            riskLevelSummary={data.riskLevelSummary}
                        />
                        <RiskPieChart
                            data={pieChartData}
                            title={pieChartTitle}
                            height={380}
                            outerRadius={110}
                            showPercentageInLegend
                        />
                    </div>
                    {showAdminTables ? (
                        <HospitalReferralTable
                            hospitalReferralsByGrade={
                                data.hospitalReferralsByGrade
                            }
                        />
                    ) : null}
                </>
            ),
        },
        {
            id: "trend",
            label: (
                <span className="flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4" aria-hidden="true" /> กราฟแนวโน้ม
                </span>
            ),
            content: (
                <div className="space-y-6">
                    <RiskLevelTrendChart
                        trendData={safeTrendData}
                        trendMode={trendMode}
                        trendHistory={data.trendHistory}
                    />
                    {!isClassTeacher ? (
                        <RiskLevelByGradeChart
                            gradeRiskData={safeGradeRiskData}
                        />
                    ) : null}
                </div>
            ),
        },
    ];

    if (
        data.activityAnalyticsApplicable &&
        data.activityAnalyticsRound === 1 &&
        data.activityProgressByRisk
    ) {
        const activityScopeLabel = data.currentRound === undefined
            ? `ผลคัดกรองครั้งที่ 1 · ${classScopeLabel}`
            : classScopeLabel;

        tabs.push({
            id: "progress",
            label: (
                <span className="flex items-center gap-1.5">
                    <BrandIcon name="worksheet" variant="compact" size={16} />
                    {data.currentRound === undefined
                        ? "การทำกิจกรรม (ครั้งที่ 1)"
                        : "การทำกิจกรรม"}
                </span>
            ),
            content: (
                <ActivitySummaryTable
                    activityProgressByRisk={data.activityProgressByRisk}
                    scopeLabel={activityScopeLabel}
                />
            ),
        });
    }

    return tabs;
}
