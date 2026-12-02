"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, X } from "lucide-react";
import { updateStudentStatus } from "@/lib/actions/student/mutations";
import {
    getStudentStatusLabel,
    STUDENT_STATUS_OPTIONS,
    type StudentStatusValue,
} from "@/lib/constants/student-status";

interface StatusStyle {
    badge: string;
    dot: string;
}

const STATUS_STYLES: Record<StudentStatusValue, StatusStyle> = {
    ACTIVE: {
        badge: "border-emerald-200 bg-emerald-50/80 text-emerald-700",
        dot: "bg-emerald-500",
    },
    RESIGNED: {
        badge: "border-rose-200 bg-rose-50/80 text-rose-700",
        dot: "bg-rose-500",
    },
    TRANSFERRED: {
        badge: "border-amber-200 bg-amber-50/80 text-amber-700",
        dot: "bg-amber-500",
    },
    GRADUATED: {
        badge: "border-blue-200 bg-blue-50/80 text-blue-700",
        dot: "bg-blue-500",
    },
};

const FALLBACK_STYLE: StatusStyle = {
    badge: "border-subtle bg-canvas text-body",
    dot: "bg-gray-400",
};

function getStatusStyle(status: string): StatusStyle {
    switch (status) {
        case "ACTIVE":
            return STATUS_STYLES.ACTIVE;
        case "RESIGNED":
            return STATUS_STYLES.RESIGNED;
        case "TRANSFERRED":
            return STATUS_STYLES.TRANSFERRED;
        case "GRADUATED":
            return STATUS_STYLES.GRADUATED;
        default:
            return FALLBACK_STYLE;
    }
}

interface StudentStatusControlProps {
    studentId: string;
    currentStatus: string;
    canEdit?: boolean;
}

export function StudentStatusControl({
    studentId,
    currentStatus,
    canEdit = false,
}: StudentStatusControlProps) {
    const router = useRouter();
    const [isEditing, setIsEditing] = useState(false);
    const [selectedStatus, setSelectedStatus] = useState(currentStatus);
    const [isPending, startTransition] = useTransition();

    const style = getStatusStyle(currentStatus);
    const hasChanged = selectedStatus !== currentStatus;

    function handleSave(): void {
        if (!hasChanged || isPending) return;

        startTransition(async () => {
            try {
                const result = await updateStudentStatus(
                    studentId,
                    selectedStatus,
                );
                if (!result.success) {
                    toast.error(result.message);
                    return;
                }

                toast.success(result.message);
                setIsEditing(false);
                router.refresh();
            } catch {
                toast.error("ไม่สามารถอัปเดตสถานะนักเรียนได้");
            }
        });
    }

    function handleCancel(): void {
        setSelectedStatus(currentStatus);
        setIsEditing(false);
    }

    // Badge view (default)
    if (!isEditing) {
        return (
            <div className="flex items-center gap-2">
                <span
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-sm font-semibold shadow-sm ${style.badge}`}
                >
                    <span
                        className={`inline-block h-2 w-2 rounded-full ${style.dot}`}
                        aria-hidden="true"
                    />
                    {getStudentStatusLabel(currentStatus)}
                </span>
                {canEdit && (
                    <button
                        type="button"
                        onClick={() => setIsEditing(true)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-subtle bg-surface text-muted-on-tint shadow-sm transition-all hover:border-emerald-300 hover:text-emerald-600 hover:shadow-md focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
                        aria-label="แก้ไขสถานะ"
                    >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                )}
            </div>
        );
    }

    // Edit view
    return (
        <div
            className="rounded-2xl border border-emerald-200 bg-surface/90 p-3 shadow-sm"
            aria-busy={isPending}
        >
            <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-muted-on-tint">
                    เปลี่ยนสถานะนักเรียน
                </span>
                <button
                    type="button"
                    onClick={handleCancel}
                    disabled={isPending}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-on-tint transition-colors hover:bg-selection hover:text-body focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
                    aria-label="ยกเลิก"
                >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
                <select
                    id="student-status"
                    value={selectedStatus}
                    aria-label="เปลี่ยนสถานะนักเรียน"
                    onChange={(event) =>
                        setSelectedStatus(event.target.value)
                    }
                    className="min-h-9 flex-1 rounded-xl border border-control bg-surface px-3 py-1.5 text-sm font-semibold text-body shadow-sm focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                    disabled={isPending}
                >
                    {STUDENT_STATUS_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </select>
                <button
                    type="button"
                    onClick={handleSave}
                    disabled={!hasChanged || isPending}
                    aria-busy={isPending}
                    className="ui-button ui-button--primary min-h-9 rounded-xl border px-4 py-1.5 text-sm font-bold transition-colors"
                >
                    {isPending ? "กำลังบันทึก..." : "บันทึก"}
                </button>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-on-tint">
                ลาออก/ย้ายออก จะปรับจำนวนนักเรียนที่นับในปีการศึกษาปัจจุบัน
            </p>
        </div>
    );
}
