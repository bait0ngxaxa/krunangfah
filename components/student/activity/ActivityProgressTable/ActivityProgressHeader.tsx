"use client";

import type { CareReturnContext } from "@/lib/constants/student-routes";

import { FileText, Rocket, CalendarDays } from "lucide-react";
import Link from "next/link";
import { getRiskLevelLabel } from "./utils";
import type { AssessmentPeriod } from "./types";
import { buttonVariants } from "@/components/ui/Button";
import { useStudentStatusLock } from "@/components/student/profile/StudentStatusContext";
import {
    getRiskLevelConfig,
    type RiskLevel,
} from "@/lib/constants/risk-levels";
import { studentHelpStartRoute } from "@/lib/constants/student-routes";

interface ActivityProgressHeaderProps {
    studentId: string;
    phqResultId: string;
    returnContext?: CareReturnContext;
    riskLevel: RiskLevel;
    completedCount: number;
    totalCount: number;
    isComplete: boolean;
    assessmentPeriod: AssessmentPeriod;
    readOnly?: boolean;
    actionLockedMessage?: string;
}

export function ActivityProgressHeader({
    studentId,
    phqResultId,
    returnContext,
    riskLevel,
    completedCount,
    totalCount,
    isComplete,
    assessmentPeriod,
    readOnly = false,
    actionLockedMessage,
}: ActivityProgressHeaderProps) {
    const progressPercent = (completedCount / totalCount) * 100;
    const riskStyle = getRiskLevelConfig(riskLevel);
    const { actionLockedMessage: effectiveLockedMessage, isLockedByStatus } =
        useStudentStatusLock(actionLockedMessage);
    const effectiveReadOnly = readOnly || isLockedByStatus;

    return (
        <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
            <div className="flex items-center gap-4">
                <div className="p-2.5 rounded-xl bg-surface border border-emerald-200 shadow-sm flex items-center justify-center">
                    <FileText className="w-7 h-7 text-emerald-600" aria-hidden="true" />
                </div>
                <div>
                    <h2 className="text-xl md:text-2xl font-bold bg-linear-to-r from-gray-800 to-gray-600 bg-clip-text text-transparent">
                        กิจกรรมช่วยเหลือนักเรียนกลุ่มสี
                        <span className={`ml-2 ${riskStyle.textColor}`}>
                            {getRiskLevelLabel(riskLevel)}
                        </span>
                    </h2>
                    <div className="flex items-center gap-1.5 mt-1">
                        <CalendarDays className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        <span className="text-sm font-medium text-emerald-600">
                            ปีการศึกษา {assessmentPeriod.academicYear} เทอม{" "}
                            {assessmentPeriod.semester} ครั้งที่{" "}
                            {assessmentPeriod.assessmentRound}
                        </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                        <span className="text-muted-on-tint text-sm font-medium">
                            ความคืบหน้า:
                        </span>
                        <div className="h-2 w-24 bg-gray-100 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-linear-to-r from-emerald-400 to-teal-500"
                                style={{ width: `${progressPercent}%` }}
                                role="progressbar"
                                aria-label="ความคืบหน้ากิจกรรม"
                                aria-valuemin={0}
                                aria-valuemax={totalCount}
                                aria-valuenow={completedCount}
                            />
                        </div>
                        <span className="text-xs text-muted-on-tint font-bold">
                            {completedCount}/{totalCount}
                        </span>
                    </div>
                </div>
            </div>
            {effectiveLockedMessage ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-700 md:max-w-sm">
                    {effectiveLockedMessage}
                </div>
            ) : null}
            {!isComplete && !effectiveReadOnly && !effectiveLockedMessage && (
                <Link
                    href={studentHelpStartRoute(studentId, phqResultId, returnContext)}
                    prefetch={false}
                    className={buttonVariants({
                        variant: "primary",
                        size: "lg",
                    })}
                >
                    <Rocket className="w-5 h-5" aria-hidden="true" />
                    ทำกิจกรรม
                </Link>
            )}
        </div>
    );
}
