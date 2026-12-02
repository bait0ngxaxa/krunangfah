"use client";

import { Check, Loader2 } from "lucide-react";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import {
    formatClassStudentCount,
    formatStudentCountRange,
} from "@/lib/utils/school-class-count";
import type { StudentCountStatus } from "../useStudentCountDraft";

interface StudentCountStatusLineProps {
    id: string;
    status: StudentCountStatus;
    onRetry: () => void;
    onRevert: () => void;
}

function formatSavedTime(savedAt: Date): string {
    return savedAt.toLocaleTimeString("th-TH", {
        timeZone: "Asia/Bangkok",
        hour: "2-digit",
        minute: "2-digit",
    });
}

const TEXT_BUTTON =
    "font-semibold text-red-700 underline-offset-2 hover:underline cursor-pointer";

/** The live region stays mounted so screen readers announce each change. */
export function StudentCountStatusLine({
    id,
    status,
    onRetry,
    onRevert,
}: StudentCountStatusLineProps) {
    return (
        <div id={id} aria-live="polite">
            <StatusContent
                status={status}
                onRetry={onRetry}
                onRevert={onRevert}
            />
        </div>
    );
}

function StatusContent({
    status,
    onRetry,
    onRevert,
}: Omit<StudentCountStatusLineProps, "id">) {
    switch (status.kind) {
        case "idle":
            return null;
        case "saving":
            return (
                <p className="mt-1 flex items-center gap-1 text-xs text-muted-on-tint">
                    <Loader2
                        className="h-3 w-3 animate-spin"
                        aria-hidden="true"
                    />
                    กำลังบันทึก…
                </p>
            );
        case "saved":
            return (
                <p className="mt-1 flex items-center gap-1 text-xs text-emerald-700">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    บันทึกแล้ว {formatSavedTime(status.savedAt)} น.
                </p>
            );
        case "invalid":
            return (
                <p className="mt-1 text-xs text-red-600">
                    {formatStudentCountRange(
                        INPUT_LIMITS.school.classStudentCount,
                    )}
                </p>
            );
        case "error":
            return (
                <div className="mt-1 text-xs text-red-600">
                    <p>
                        บันทึกไม่สำเร็จ: {status.message} · ในระบบยังเป็น{" "}
                        {formatClassStudentCount(status.serverValue)}
                    </p>
                    <div className="mt-0.5 flex gap-3">
                        <button
                            type="button"
                            onClick={onRetry}
                            className={TEXT_BUTTON}
                        >
                            ลองอีกครั้ง
                        </button>
                        <button
                            type="button"
                            onClick={onRevert}
                            className={TEXT_BUTTON}
                        >
                            คืนค่าเดิม
                        </button>
                    </div>
                </div>
            );
    }
}
