import { getActivityProgress } from "@/lib/actions/activity";
import {
    canGenerateActivitiesForAssessmentRound,
    getActivitySequenceSummary,
} from "@/lib/actions/activity/constants";
import type { ActivityProgressTableProps } from "./types";
import { getActivityNumbers } from "./utils";
import { ActivityProgressHeader } from "./ActivityProgressHeader";
import { ActivityRow } from "./ActivityRow";
import { QueryErrorState } from "@/components/ui/QueryErrorState";

/**
 * Server Component — fetches data and composes sub-components
 */
export async function ActivityProgressTable({
    studentId,
    phqResultId,
    returnContext,
    riskLevel,
    assessmentPeriod,
    readOnly = false,
    actionLockedMessage,
}: ActivityProgressTableProps) {
    if (!canGenerateActivitiesForAssessmentRound(assessmentPeriod.assessmentRound)) {
        return (
            <div
                className="rounded-2xl border border-sky-200 bg-sky-50/70 p-6"
                role="status"
            >
                <p className="text-center text-sm font-medium leading-6 text-sky-800">
                    ผลคัดกรองครั้งที่ {assessmentPeriod.assessmentRound}{" "}
                    เป็นการประเมินปลายเทอม
                    ไม่มีชุดกิจกรรมต่อจากผลคัดกรองนี้
                </p>
            </div>
        );
    }

    const activityNumbers = getActivityNumbers(riskLevel);

    if (activityNumbers.length === 0) {
        return null;
    }

    const result = await getActivityProgress(studentId, phqResultId);

    if (result.status === "transient_error") {
        return (
            <QueryErrorState
                requestId={result.requestId}
                message={result.message}
            />
        );
    }

    if (result.status === "forbidden" || result.status === "not_found") {
        return (
            <div
                className="rounded-2xl border border-amber-200 bg-amber-50 p-6"
                role="alert"
            >
                <p className="text-center text-amber-800">
                    ไม่มีสิทธิ์เข้าถึงข้อมูลกิจกรรม
                </p>
            </div>
        );
    }

    const progressData = result.data;
    if (result.status === "empty") {
        return (
            <div className="rounded-2xl border border-gray-200 bg-white p-6">
                <p className="text-center text-gray-600">
                    ยังไม่มีข้อมูลกิจกรรมสำหรับผลประเมินนี้
                </p>
            </div>
        );
    }
    const activitySummary = getActivitySequenceSummary(
        riskLevel,
        progressData,
    );

    return (
        <div className="relative overflow-hidden rounded-3xl border border-gray-200 bg-white/95 p-6 shadow-sm transition-base duration-300 hover:shadow-md md:p-8">
            <div className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full bg-emerald-100/40 glow-blob-k125" />
            <ActivityProgressHeader
                studentId={studentId}
                phqResultId={phqResultId}
                returnContext={returnContext}
                riskLevel={riskLevel}
                completedCount={activitySummary.completedCount}
                totalCount={activityNumbers.length}
                isComplete={activitySummary.isComplete}
                assessmentPeriod={assessmentPeriod}
                readOnly={readOnly}
                actionLockedMessage={actionLockedMessage}
            />

            <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
                <table className="w-full" aria-label="กิจกรรมช่วยเหลือนักเรียน">
                    <thead className="hidden md:table-header-group">
                        <tr className="border-b border-gray-200 bg-slate-50/90 text-gray-700">
                            <th className="px-6 py-4 text-left font-bold">
                                กิจกรรมที่ต้องทำ
                            </th>
                            <th className="px-6 py-4 text-left font-bold">
                                วันที่นัดหมาย
                            </th>
                            <th className="px-6 py-4 text-left font-bold">
                                ครูผู้ทำกิจกรรม
                            </th>
                            <th className="px-6 py-4 text-left font-bold">
                                สถานะ
                            </th>
                        </tr>
                    </thead>

                    <tbody className="block divide-y divide-gray-100 md:table-row-group">
                        {progressData.map((progress, index) => (
                            <ActivityRow
                                key={progress.id}
                                progress={progress}
                                index={index}
                                readOnly={readOnly}
                            />
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
