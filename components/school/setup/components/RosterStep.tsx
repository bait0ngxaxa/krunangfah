"use client";

import { ButtonSpinner } from "@/components/ui/Button";
import { Users, ArrowLeft, ArrowRight } from "lucide-react";
import { TeacherRosterEditor } from "@/components/school/roster";
import type { RosterStepProps } from "../types";

export function RosterStep({
    isProgressPending,
    isBackPending,
    roster,
    classes,
    onUpdate,
    onBack,
    onNext,
}: RosterStepProps) {
    const isForwardPending = isProgressPending && !isBackPending;
    return (
        <div className="relative overflow-hidden rounded-2xl border-2 border-subtle bg-surface p-4 shadow-sm sm:p-8">
            <div className="relative z-10 mb-6 flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-2 border-control bg-surface shadow-md">
                    <Users className="h-5 w-5 text-accent stroke-[2.5]" />
                </div>
                <div className="min-w-0">
                    <h2 className="break-words text-lg font-bold text-heading">
                        รายชื่อครู
                    </h2>
                    <p className="break-words text-sm text-muted-on-tint">
                        ลงข้อมูลครูทั้งหมดในโรงเรียน (เพื่อใช้ตอน invite
                        ภายหลัง)
                    </p>
                </div>
            </div>

            <TeacherRosterEditor
                initialRoster={roster}
                schoolClasses={classes}
                onUpdate={onUpdate}
            />

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <button
                    type="button"
                    onClick={onBack}
                    disabled={isProgressPending}
                    aria-busy={isBackPending}
                    className="ui-button ui-button--secondary flex min-w-0 items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 font-bold transition-colors"
                >
                    {isBackPending ? <ButtonSpinner /> : <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    <span className="min-w-0 break-words">{isBackPending ? "กำลังย้อนกลับ…" : "ย้อนกลับ"}</span>
                </button>
                <button
                    type="button"
                    onClick={onNext}
                    disabled={isProgressPending}
                    aria-busy={isForwardPending}
                    className="ui-button ui-button--primary flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 font-bold transition-colors"
                >
                    <span className="min-w-0 break-words">{isForwardPending ? "กำลังบันทึก…" : "ถัดไป"}</span>
                    {isForwardPending ? <ButtonSpinner /> : <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
                </button>
            </div>
            {roster.length === 0 && (
                <p className="mt-2 text-center text-xs leading-5 text-muted-on-tint">
                    ข้ามได้ แล้วเพิ่มรายชื่อครูหลังจากตั้งค่าเสร็จ
                </p>
            )}
        </div>
    );
}
