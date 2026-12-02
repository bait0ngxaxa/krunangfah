"use client";

import { ButtonSpinner } from "@/components/ui/Button";
import { ClipboardCheck, ArrowLeft, Check } from "lucide-react";
import { SetupSummary } from "@/components/school/SetupSummary";
import type { SummaryStepProps } from "../types";

export function SummaryStep({
    isProgressPending,
    isBackPending,
    schoolName,
    province,
    classes,
    roster,
    canFinish,
    onBack,
    onFinish,
}: SummaryStepProps) {
    const isForwardPending = isProgressPending && !isBackPending;
    return (
        <div className="relative overflow-hidden rounded-2xl border-2 border-subtle bg-surface p-4 shadow-sm sm:p-8">
            <div className="relative z-10 mb-6 flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-selection shadow-md">
                    <ClipboardCheck className="h-5 w-5 text-accent stroke-[2.5]" />
                </div>
                <div className="min-w-0">
                    <h2 className="break-words text-lg font-bold text-heading">
                        สรุปข้อมูล
                    </h2>
                    <p className="break-words text-sm text-muted-on-tint">
                        ตรวจสอบข้อมูลทั้งหมดก่อนเสร็จสิ้น
                    </p>
                </div>
            </div>

            {!canFinish && (
                <p
                    role="alert"
                    className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-600"
                >
                    ยังไม่มีข้อมูลโรงเรียน กรุณาย้อนกลับไปกรอกข้อมูลให้ครบก่อนเสร็จสิ้น
                </p>
            )}

            <SetupSummary
                schoolName={schoolName}
                province={province}
                classes={classes}
                roster={roster}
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
                    onClick={onFinish}
                    disabled={!canFinish || isProgressPending}
                    aria-busy={isForwardPending}
                    className="ui-button ui-button--primary flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 font-bold transition-colors"
                >
                    {isForwardPending ? <ButtonSpinner /> : <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    <span className="min-w-0 break-words">
                        {isForwardPending ? "กำลังบันทึก…" : "เสร็จสิ้นและเข้าสู่ระบบ"}
                    </span>
                </button>
            </div>
        </div>
    );
}
