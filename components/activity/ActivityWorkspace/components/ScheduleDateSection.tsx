"use client";

import { ButtonSpinner } from "@/components/ui/Button";
import { useId, type ReactElement } from "react";
import { CalendarDays, Check, X } from "lucide-react";
import { ScheduleConflictNotice } from "@/components/activity/ScheduleConflictNotice";
import { useScheduledDateEditor } from "@/components/activity/useScheduledDateEditor";
import { formatScheduledDate } from "@/lib/utils/scheduled-date";

interface ScheduleDateSectionProps {
    activityProgressId: string;
    currentDate: Date | string | null;
    status: string;
}

function formatDateThai(date: string): string {
    return formatScheduledDate(date, {
        weekday: "short",
        month: "long",
        day: "numeric",
        year: "numeric",
    });
}

/**
 * Section for selecting/editing the scheduled appointment date
 * within the ActivityWorkspace page.
 */
export function ScheduleDateSection(props: ScheduleDateSectionProps): ReactElement {
    return <ScheduleDateEditor key={props.activityProgressId} {...props} />;
}

function ScheduleDateEditor({
    activityProgressId,
    currentDate,
    status,
}: ScheduleDateSectionProps): ReactElement {
    const dateLabelId = useId();
    const editor = useScheduledDateEditor(activityProgressId, currentDate);
    const { savedDate, isEditing, isSaving, error } = editor;
    const isLocked = status === "locked";
    const isCompleted = status === "completed";
    const isDisabled = isLocked || isCompleted;

    return (
        <div className="mb-6 rounded-2xl border border-subtle/80 bg-surface/90 p-4 shadow-sm">
            <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-subtle bg-surface shadow-sm">
                        <CalendarDays className="w-5 h-5 text-cyan-600" />
                    </div>
                    <div>
                        <span id={dateLabelId} className="text-sm font-bold text-body">
                            วันนัดหมาย
                        </span>
                        {!isEditing && (
                            <p className="text-xs text-muted-on-tint mt-0.5">
                                {isLocked
                                    ? "กิจกรรมยังล็อคอยู่"
                                    : isCompleted
                                      ? savedDate
                                          ? formatDateThai(savedDate)
                                          : "กิจกรรมนี้จบแล้ว"
                                    : savedDate
                                      ? formatDateThai(savedDate)
                                      : "ยังไม่ได้นัดหมาย"}
                            </p>
                        )}
                    </div>
                </div>

                {isDisabled ? (
                    <span className="text-xs text-muted-on-tint italic">
                        {isCompleted
                            ? "กิจกรรมนี้จบแล้ว"
                            : "ไม่สามารถนัดหมายได้"}
                    </span>
                ) : isEditing ? (
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <input
                            type="date"
                            aria-labelledby={dateLabelId}
                            value={editor.value}
                            onChange={(e) => editor.change(e.target.value)}
                            className="min-h-11 w-40 max-w-full rounded-lg lg:min-h-0 border border-control bg-surface px-3 py-1.5 text-sm focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                            disabled={isSaving}
                        />
                        <button
                            type="button"
                            onClick={() => void editor.save()}
                            disabled={!editor.canSave}
                            aria-busy={isSaving}
                            className="ui-button ui-button--primary inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg lg:min-h-0 lg:min-w-0 p-1.5 transition-colors"
                            title="บันทึก"
                        >
                            {isSaving ? (
                                <ButtonSpinner />
                            ) : (
                                <Check className="w-4 h-4" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={editor.cancel}
                            disabled={isSaving}
                            className="ui-button ui-button--secondary inline-flex min-h-11 min-w-11 items-center justify-center p-1.5 rounded-lg lg:min-h-0 lg:min-w-0 transition-colors border"
                            title="ยกเลิก"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={editor.open}
                        className="ui-button ui-button--secondary flex min-h-11 lg:min-h-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors"
                    >
                        <CalendarDays className="w-3.5 h-3.5" />
                        {savedDate ? "เปลี่ยนวัน" : "เลือกวันนัดหมาย"}
                    </button>
                )}
            </div>
            {!isDisabled && <ScheduleConflictNotice editor={editor} />}
            {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        </div>
    );
}
