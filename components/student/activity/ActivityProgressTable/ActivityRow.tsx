import { CheckCircle2, Lock } from "lucide-react";
import { getActivityName } from "./utils";
import { WorksheetPreviewButton } from "../WorksheetPreviewButton";
import { StatusAwareScheduleDateCell } from "./StatusAwareScheduleDateCell";
import { AssessmentDetail } from "./AssessmentDetail";
import type { ActivityProgress } from "./types";

interface ActivityRowProps {
    progress: ActivityProgress;
    index: number;
    readOnly?: boolean;
}

function StatusBadge({ status }: { status: string }) {
    const isCompleted = status === "completed";
    const isLocked = status === "locked";

    const badgeClass = isCompleted
        ? "bg-green-50 text-green-700 border border-green-200"
        : isLocked
          ? "bg-canvas text-muted-on-tint border border-subtle"
          : "bg-yellow-50 text-yellow-700 border border-yellow-200";

    const label = isCompleted ? "เสร็จแล้ว" : isLocked ? "ล็อค" : "กำลังทำ";

    return (
        <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold ${badgeClass}`}
        >
            {isCompleted && (
                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
            )}
            {label}
        </span>
    );
}

export function ActivityRow({ progress, index, readOnly = false }: ActivityRowProps) {
    const isLocked = progress.status === "locked";
    const isCompleted = progress.status === "completed";
    const activityName = getActivityName(progress.activityNumber);
    const hasAssessment = progress.activityNumber === 1 && Boolean(
        progress.internalProblems || progress.externalProblems,
    );

    const iconBgColor = isLocked
        ? "bg-gray-100 text-muted-on-tint"
        : isCompleted
          ? "bg-green-100 text-green-600"
          : "bg-emerald-100 text-emerald-600";

    return (
        <>
            <tr
                className={`
                    block md:table-row
                    bg-white md:bg-transparent
                    border border-gray-200 md:border-none rounded-2xl md:rounded-none
                    p-5 md:p-0
                    mb-4 md:mb-0
                    shadow-sm md:shadow-none
                    hover:bg-slate-50/80 transition-colors
                    ${isLocked ? "opacity-60 grayscale" : ""}
                `}
            >
                {/* Column 1: Activity Name */}
                <td className="block md:table-cell md:px-6 md:py-5 mb-4 md:mb-0">
                    <div className="flex items-center gap-4">
                        <span
                            className={`w-10 h-10 md:w-8 md:h-8 ${iconBgColor} rounded-xl flex items-center justify-center text-sm font-bold shrink-0 shadow-sm transition-transform hover:scale-110`}
                        >
                            {isLocked ? (
                                <Lock
                                    className="w-5 h-5 md:w-4 md:h-4"
                                    aria-hidden="true"
                                />
                            ) : isCompleted ? (
                                <CheckCircle2
                                    className="w-5 h-5 md:w-4 md:h-4"
                                    aria-hidden="true"
                                />
                            ) : (
                                index + 1
                            )}
                        </span>
                        <div className="flex-1 md:flex-none">
                            <span
                                className={`font-bold block text-lg md:text-sm ${
                                    isLocked ? "text-muted-on-tint" : "text-heading"
                                }`}
                            >
                                {activityName}
                            </span>
                            {/* Mobile: Show status badge inline */}
                            <div className="md:hidden mt-2">
                                <StatusBadge status={progress.status} />
                            </div>
                        </div>
                    </div>
                </td>

                {/* Column 2: Scheduled Date */}
                <td className="block md:table-cell md:px-6 md:py-5 mb-2 md:mb-0">
                    <div className="flex items-center justify-between md:block">
                        <span className="font-medium md:hidden text-muted-on-tint text-sm">
                            วันที่:{" "}
                        </span>
                        <StatusAwareScheduleDateCell
                            activityProgressId={progress.id}
                            currentDate={progress.scheduledDate}
                            isLocked={isLocked}
                            readOnly={readOnly || isCompleted}
                        />
                    </div>
                </td>

                {/* Column 3: Teacher */}
                <td className="block md:table-cell md:px-6 md:py-5 mb-4 md:mb-0">
                    <div className="flex items-center justify-between md:block">
                        <span className="font-medium md:hidden text-muted-on-tint text-sm">
                            ครู:{" "}
                        </span>
                        <span className="text-body text-sm">
                            {progress.teacher?.teacher
                                ? `${progress.teacher.teacher.firstName} ${progress.teacher.teacher.lastName}`
                                : "-"}
                        </span>
                    </div>
                </td>

                {/* Column 4: Status / Action */}
                <td className="block md:table-cell md:px-6 md:py-5 md:text-left border-t border-subtle md:border-none pt-4 md:pt-0">
                    {/* Desktop: Show status badge or preview button */}
                    <div className="hidden md:flex justify-start">
                        {isLocked ? (
                            <StatusBadge status={progress.status} />
                        ) : (
                            <WorksheetPreviewButton
                                uploads={progress.worksheetUploads}
                                isCompleted={isCompleted}
                                activityNumber={progress.activityNumber}
                            />
                        )}
                    </div>

                    {/* Mobile: Show preview button if completed */}
                    {!isLocked &&
                        isCompleted &&
                        progress.worksheetUploads.length > 0 && (
                            <div className="md:hidden flex justify-end">
                                <WorksheetPreviewButton
                                    uploads={progress.worksheetUploads}
                                    isCompleted={isCompleted}
                                    activityNumber={progress.activityNumber}
                                />
                            </div>
                        )}

                    {/* Mobile: Show assessment detail inline */}
                    {hasAssessment && (
                        <div className="md:hidden mt-4 border-t border-subtle pt-3">
                            <AssessmentDetail progress={progress} />
                        </div>
                    )}
                </td>
            </tr>

            {/* Desktop: Assessment detail row (spans all columns) */}
            {hasAssessment && (
                <tr className="hidden md:table-row">
                    <td
                        colSpan={4}
                        className="px-6 pb-5 pt-0"
                    >
                        <AssessmentDetail progress={progress} />
                    </td>
                </tr>
            )}
        </>
    );
}

