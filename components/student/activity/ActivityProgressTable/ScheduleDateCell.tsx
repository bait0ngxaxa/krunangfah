"use client";

import type { ReactElement } from "react";
import { CalendarDays, Check, X } from "lucide-react";
import { ScheduleConflictNotice } from "@/components/activity/ScheduleConflictNotice";
import { useScheduledDateEditor } from "@/components/activity/useScheduledDateEditor";
import { ButtonSpinner } from "@/components/ui/Button";
import { formatScheduledDate } from "@/lib/utils/scheduled-date";

interface ScheduleDateCellProps {
    activityProgressId: string;
    currentDate: Date | null;
    isLocked: boolean;
    readOnly?: boolean;
}

function formatDateThai(date: string): string {
    return formatScheduledDate(date, {
        month: "short",
        day: "numeric",
        year: "numeric",
    });
}

export function ScheduleDateCell(props: ScheduleDateCellProps): ReactElement {
    return <ScheduleDateCellEditor key={props.activityProgressId} {...props} />;
}

function ScheduleDateCellEditor({
    activityProgressId,
    currentDate,
    isLocked,
    readOnly = false,
}: ScheduleDateCellProps): ReactElement {
    const editor = useScheduledDateEditor(activityProgressId, currentDate);
    const { savedDate, isSaving, error } = editor;

    if (isLocked) {
        return (
            <span className="text-muted-on-tint italic text-sm">
                ยังไม่ได้นัดหมาย
            </span>
        );
    }

    // readOnly mode — แสดงวันที่อย่างเดียว ไม่ให้แก้ไข
    if (readOnly) {
        return savedDate ? (
            <span className="text-body font-medium text-sm">
                {formatDateThai(savedDate)}
            </span>
        ) : (
            <span className="text-muted-on-tint italic text-sm">
                ยังไม่ได้นัดหมาย
            </span>
        );
    }

    if (editor.isEditing) {
        return (
            <div>
                <div className="flex items-center gap-1.5">
                    <input
                        type="date"
                        aria-label="วันนัดหมาย"
                        value={editor.value}
                        onChange={(e) => editor.change(e.target.value)}
                        className="border border-control hover:border-focus focus:border-focus rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-focus w-36"
                        disabled={isSaving}
                    />
                    <button
                        type="button"
                        onClick={() => void editor.save()}
                        disabled={!editor.canSave}
                        aria-busy={isSaving}
                        className="ui-button ui-button--primary inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors"
                        title="บันทึก"
                        aria-label="บันทึกวันนัดหมาย"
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
                        className="ui-button ui-button--secondary inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors"
                        title="ยกเลิก"
                        aria-label="ยกเลิกการแก้ไขวันนัดหมาย"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
                <ScheduleConflictNotice editor={editor} />
                {error && (
                    <p role="alert" className="mt-2 max-w-64 text-sm text-danger">
                        {error}
                    </p>
                )}
            </div>
        );
    }

    return (
        <button
            type="button"
            onClick={editor.open}
            className="group flex items-center gap-1.5 hover:bg-emerald-50 rounded-lg px-2 py-1 transition-colors cursor-pointer"
            title="เลือกวันนัดหมาย"
        >
            {savedDate ? (
                <span className="text-body font-medium text-sm">
                    {formatDateThai(savedDate)}
                </span>
            ) : (
                <span className="text-muted-on-tint italic text-sm">
                    ยังไม่ได้นัดหมาย
                </span>
            )}
            <CalendarDays className="w-3.5 h-3.5 text-muted-on-tint group-hover:text-emerald-600 transition-colors" />
        </button>
    );
}
