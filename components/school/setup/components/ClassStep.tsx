"use client";

import { ButtonSpinner } from "@/components/ui/Button";
import { LayoutGrid, ArrowRight, AlertTriangle } from "lucide-react";
import { ClassListEditor } from "@/components/school/classes";
import type { ClassStepProps } from "../types";

export function ClassStep({
    isProgressPending,
    classes,
    currentAcademicYear,
    onUpdate,
    onNext,
}: ClassStepProps) {
    return (
        <div className="relative overflow-hidden rounded-2xl border-2 border-subtle bg-surface p-4 shadow-sm sm:p-8">
            <div className="relative z-10 mb-6 flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-2 border-control bg-surface shadow-md">
                    <LayoutGrid className="h-5 w-5 text-accent stroke-[2.5]" />
                </div>
                <div className="min-w-0">
                    <h2 className="break-words text-lg font-bold text-heading">
                        ห้องเรียน
                    </h2>
                    <p className="break-words text-sm text-muted-on-tint">
                        เพิ่มห้องเรียนของโรงเรียน
                        (สามารถแก้ไขได้ภายหลัง)
                    </p>
                </div>
            </div>

            {currentAcademicYear ? (
                <ClassListEditor
                    initialClasses={classes}
                    academicYears={[currentAcademicYear]}
                    lockAcademicYearSelection
                    onUpdate={onUpdate}
                />
            ) : (
                <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-orange-700">
                    <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" />
                        <div>
                            <p className="text-sm font-bold">
                                ไม่พบปีการศึกษาปัจจุบัน
                            </p>
                            <p className="mt-1 text-sm">
                                กรุณาติดต่อผู้ดูแลระบบก่อนเพิ่มห้องเรียน
                            </p>
                        </div>
                    </div>
                </div>
            )}

            <div className="mt-6 flex gap-3">
                <button
                    type="button"
                    onClick={onNext}
                    disabled={!currentAcademicYear || isProgressPending}
                    aria-busy={isProgressPending}
                    className="ui-button ui-button--primary flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 font-bold transition-colors"
                >
                    <span className="min-w-0 break-words">{isProgressPending ? "กำลังบันทึก…" : "ถัดไป"}</span>
                    {isProgressPending ? <ButtonSpinner /> : <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
                </button>
            </div>
            {classes.length === 0 && (
                <p className="mt-2 text-center text-xs leading-5 text-muted-on-tint">
                    ข้ามได้ โดยเพิ่มห้องเรียนที่{" "}
                    <span className="text-emerald-500">
                        จัดการห้องเรียน
                    </span>{" "}
                    ในภายหลังได้เลย
                </p>
            )}
        </div>
    );
}
