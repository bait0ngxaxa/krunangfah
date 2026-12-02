"use client";

import { ButtonSpinner } from "@/components/ui/Button";
import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, X } from "lucide-react";
import { updateScheduledDate } from "@/lib/actions/activity/mutations";

interface ScheduleDateSectionProps {
    activityProgressId: string;
    currentDate: Date | string | null;
    status: string;
}

function formatDateThai(date: Date | string): string {
    return new Date(date).toLocaleDateString("th-TH", {
        weekday: "short",
        month: "long",
        day: "numeric",
        year: "numeric",
    });
}

function toInputDateValue(date: Date | string): string {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

/**
 * Section for selecting/editing the scheduled appointment date
 * within the ActivityWorkspace page.
 */
export function ScheduleDateSection({
    activityProgressId,
    currentDate,
    status,
}: ScheduleDateSectionProps) {
    const dateLabelId = useId();
    const saveLock = useRef(false);
    const [error, setError] = useState<string | null>(null);
    const [isEditing, setIsEditing] = useState(false);
    const [dateValue, setDateValue] = useState(
        currentDate ? toInputDateValue(currentDate) : "",
    );
    const [isPending, startTransition] = useTransition();
    const router = useRouter();
    const isLocked = status === "locked";
    const isCompleted = status === "completed";
    const isDisabled = isLocked || isCompleted;

    const handleSave = (): void => {
        if (!dateValue || isDisabled || saveLock.current) return;
        saveLock.current = true;
        setError(null);
        startTransition(async () => {
            try {
                const result = await updateScheduledDate(activityProgressId, dateValue);
                if (result.success) {
                    setIsEditing(false);
                    router.refresh();
                } else {
                    setError(result.error || "เกิดข้อผิดพลาดในการบันทึกวันนัดหมาย");
                }
            } catch {
                setError("เกิดข้อผิดพลาดในการบันทึกวันนัดหมาย");
            } finally {
                saveLock.current = false;
            }
        });
    };

    const handleCancel = (): void => {
        if (saveLock.current) return;
        setError(null);
        setDateValue(currentDate ? toInputDateValue(currentDate) : "");
        setIsEditing(false);
    };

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
                                      ? currentDate
                                          ? formatDateThai(currentDate)
                                          : "กิจกรรมนี้จบแล้ว"
                                    : currentDate
                                      ? formatDateThai(currentDate)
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
                            value={dateValue}
                            onChange={(e) => setDateValue(e.target.value)}
                            className="min-h-11 w-40 max-w-full rounded-lg lg:min-h-0 border border-control bg-surface px-3 py-1.5 text-sm focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                            disabled={isPending}
                        />
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={isPending || !dateValue}
                            aria-busy={isPending}
                            className="ui-button ui-button--primary inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg lg:min-h-0 lg:min-w-0 p-1.5 transition-colors"
                            title="บันทึก"
                        >
                            {isPending ? (
                                <ButtonSpinner />
                            ) : (
                                <Check className="w-4 h-4" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={handleCancel}
                            disabled={isPending}
                            className="ui-button ui-button--secondary inline-flex min-h-11 min-w-11 items-center justify-center p-1.5 rounded-lg lg:min-h-0 lg:min-w-0 transition-colors border"
                            title="ยกเลิก"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={() => setIsEditing(true)}
                        className="ui-button ui-button--secondary flex min-h-11 lg:min-h-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors"
                    >
                        <CalendarDays className="w-3.5 h-3.5" />
                        {currentDate ? "เปลี่ยนวัน" : "เลือกวันนัดหมาย"}
                    </button>
                )}
            </div>
            {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        </div>
    );
}
