"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, X } from "lucide-react";
import { updateScheduledDate } from "@/lib/actions/activity/mutations";
import { ButtonSpinner } from "@/components/ui/Button";

interface ScheduleDateCellProps {
    activityProgressId: string;
    currentDate: Date | null;
    isLocked: boolean;
    readOnly?: boolean;
}

function formatDateThai(date: Date): string {
    return new Date(date).toLocaleDateString("th-TH", {
        month: "short",
        day: "numeric",
        year: "numeric",
    });
}

function toInputDateValue(date: Date): string {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

export function ScheduleDateCell({
    activityProgressId,
    currentDate,
    isLocked,
    readOnly = false,
}: ScheduleDateCellProps) {
    const [isEditing, setIsEditing] = useState(false);
    const [dateValue, setDateValue] = useState(
        currentDate ? toInputDateValue(currentDate) : "",
    );
    const [isPending, startTransition] = useTransition();
    const router = useRouter();

    if (isLocked) {
        return (
            <span className="text-muted-on-tint italic text-sm">
                ยังไม่ได้นัดหมาย
            </span>
        );
    }

    // readOnly mode — แสดงวันที่อย่างเดียว ไม่ให้แก้ไข
    if (readOnly) {
        return currentDate ? (
            <span className="text-body font-medium text-sm">
                {formatDateThai(currentDate)}
            </span>
        ) : (
            <span className="text-muted-on-tint italic text-sm">
                ยังไม่ได้นัดหมาย
            </span>
        );
    }

    if (isEditing) {
        return (
            <div className="flex items-center gap-1.5">
                <input
                    type="date"
                    value={dateValue}
                    onChange={(e) => setDateValue(e.target.value)}
                    className="border border-control hover:border-focus focus:border-focus rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-focus w-36"
                    disabled={isPending}
                />
                <button
                    type="button"
                    onClick={() => {
                        if (!dateValue) return;
                        startTransition(async () => {
                            const result = await updateScheduledDate(
                                activityProgressId,
                                dateValue,
                            );
                            if (result.success) {
                                setIsEditing(false);
                                router.refresh();
                            }
                        });
                    }}
                    disabled={isPending || !dateValue}
                    aria-busy={isPending}
                    className="ui-button ui-button--primary inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors"
                    title="บันทึก"
                    aria-label="บันทึกวันนัดหมาย"
                >
                    {isPending ? (
                        <ButtonSpinner />
                    ) : (
                        <Check className="w-4 h-4" />
                    )}
                </button>
                <button
                    type="button"
                    onClick={() => {
                        setDateValue(
                            currentDate ? toInputDateValue(currentDate) : "",
                        );
                        setIsEditing(false);
                    }}
                    disabled={isPending}
                    className="ui-button ui-button--secondary inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors"
                    title="ยกเลิก"
                    aria-label="ยกเลิกการแก้ไขวันนัดหมาย"
                >
                    <X className="w-4 h-4" />
                </button>
            </div>
        );
    }

    return (
        <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="group flex items-center gap-1.5 hover:bg-emerald-50 rounded-lg px-2 py-1 transition-colors cursor-pointer"
            title="เลือกวันนัดหมาย"
        >
            {currentDate ? (
                <span className="text-body font-medium text-sm">
                    {formatDateThai(currentDate)}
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
