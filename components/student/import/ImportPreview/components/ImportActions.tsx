import { type ReactElement, type Ref, useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Info } from "lucide-react";
import type { IncompleteActivityInfo } from "@/lib/actions/student/types";
import { Button, ButtonSpinner } from "@/components/ui/Button";
import type { ImportWarningStudent, ZeroScoreWarningInfo } from "../types";
import { useImportErrorModalEffects } from "../../useImportErrorModalEffects";
import { NumericStudentIdWarning } from "./NumericStudentIdWarning";

interface ImportActionsProps {
    onCancel: () => void;
    cancelRef?: Ref<HTMLButtonElement>;
    /** Receives the numeric-code count the user saw when confirming */
    onSave: (acknowledgedNumericCount: number) => void;
    isLoading: boolean;
    canSave: boolean;
    studentCount: number;
    /** Display label for the selected academic year (e.g. "2569 เทอม 1") */
    academicYearLabel: string;
    assessmentRound: number;
    incompleteWarning: IncompleteActivityInfo | null;
    zeroScoreWarning: ZeroScoreWarningInfo | null;
    numericStudentIdRows: ImportWarningStudent[];
}

/**
 * Action buttons with two-step confirmation before import
 */
export function ImportActions({
    onCancel,
    cancelRef,
    onSave,
    isLoading,
    canSave,
    studentCount,
    academicYearLabel,
    assessmentRound,
    incompleteWarning,
    zeroScoreWarning,
    numericStudentIdRows,
}: ImportActionsProps): ReactElement {
    const numericStudentIdCount = numericStudentIdRows.length;
    const modalRef = useRef<HTMLDivElement>(null);
    // Snapshot taken when the dialog opens; if the payload's numeric count
    // changes while it is open, the dialog closes and must be reopened.
    const [numericCountAtOpen, setNumericCountAtOpen] = useState<number | null>(null);
    if (numericCountAtOpen !== null && numericCountAtOpen !== numericStudentIdCount) {
        setNumericCountAtOpen(null);
    }
    const showConfirm = numericCountAtOpen !== null && numericCountAtOpen === numericStudentIdCount;
    const setShowConfirm = (open: boolean): void => {
        setNumericCountAtOpen(open ? numericStudentIdCount : null);
    };

    const handleCancelConfirm = useCallback((): void => {
        setNumericCountAtOpen(null);
    }, []);
    useImportErrorModalEffects({ isOpen: showConfirm, onClose: handleCancelConfirm, modalRef });

    const handleSaveClick = (): void => {
        if (!canSave || isLoading || showConfirm) {
            return;
        }

        setShowConfirm(true);
    };

    const handleConfirm = (): void => {
        if (!canSave || isLoading) {
            setShowConfirm(false);
            return;
        }

        setShowConfirm(false);
        onSave(numericStudentIdCount);
    };

    return (
        <div className="space-y-4 pt-4">
            {/* Confirmation Modal */}
            {showConfirm && createPortal(
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-3 backdrop-blur-sm sm:p-4"
                    style={{ overscrollBehavior: "contain" }}
                    onClick={handleCancelConfirm}
                >
                    <div
                        ref={modalRef}
                        tabIndex={-1}
                        className="grid max-h-[calc(100dvh-1.5rem)] w-full max-w-3xl grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-2xl border border-amber-100 bg-surface shadow-dialog motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-200 sm:max-h-[calc(100dvh-2rem)]"
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="import-confirm-title"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="border-b border-amber-100 bg-amber-50 px-4 py-3 sm:px-6 sm:py-5">
                            <div className="flex items-start gap-3">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100">
                                    <AlertTriangle className="h-5 w-5 text-amber-600" />
                                </div>
                                <div className="min-w-0">
                                    <h3
                                        id="import-confirm-title"
                                        className="text-base font-bold text-amber-800"
                                    >
                                        ยืนยันการนำเข้าข้อมูล
                                    </h3>
                                    <p className="mt-1 break-words text-sm text-amber-700">
                                        กรุณาตรวจสอบข้อมูลให้ถูกต้องก่อนกดยืนยัน
                                        เมื่อนำเข้าแล้วจะไม่สามารถยกเลิกได้
                                    </p>
                                    {(zeroScoreWarning || numericStudentIdCount > 0) && (
                                        <p className="mt-1 break-words text-xs font-semibold text-amber-800">
                                            {zeroScoreWarning && (
                                                <>คะแนนข้อ 1–9 เป็น 0 ({zeroScoreWarning.students.length} คน)</>
                                            )}
                                            {zeroScoreWarning && numericStudentIdCount > 0 && " · "}
                                            {numericStudentIdCount > 0 && <>รหัสนักเรียนเป็นตัวเลข {numericStudentIdCount} รายการ</>}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div tabIndex={0} role="region" aria-label="รายละเอียดการนำเข้า" className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 sm:px-6 sm:py-5">
                            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                                <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2">
                                    <span className="block text-xs text-muted-on-tint">
                                        ปีการศึกษา
                                    </span>
                                    <span className="block break-words font-bold text-heading">
                                        {academicYearLabel || "ยังไม่ได้เลือก"}
                                    </span>
                                </div>
                                <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2">
                                    <span className="block text-xs text-muted-on-tint">
                                        รอบการประเมิน
                                    </span>
                                    <span className="font-bold text-heading">
                                        ครั้งที่ {assessmentRound}
                                    </span>
                                </div>
                                <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2">
                                    <span className="block text-xs text-muted-on-tint">
                                        จำนวนนักเรียน
                                    </span>
                                    <span className="font-bold text-heading">
                                        {studentCount} คน
                                    </span>
                                </div>
                            </div>

                            {incompleteWarning?.hasIncomplete && (
                                <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
                                    <div className="flex items-start gap-2">
                                        <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                                        <p className="break-words text-sm font-bold text-amber-800">
                                            พบนักเรียน{" "}
                                            {incompleteWarning.studentCount} คน
                                            ยังมีกิจกรรมจากการคัดกรองครั้งที่{" "}
                                            {incompleteWarning.previousRound} ไม่ครบ (
                                            {incompleteWarning.activityCount}{" "}
                                            กิจกรรม)
                                        </p>
                                    </div>
                                    <p className="ml-7 break-words text-xs text-amber-700">
                                        สามารถนำเข้าผลคัดกรองครั้งที่{" "}
                                        {assessmentRound} ได้ตามปกติ
                                    </p>
                                </div>
                            )}

                            {numericStudentIdCount > 0 && (
                                <NumericStudentIdWarning students={numericStudentIdRows} />
                            )}

                            {zeroScoreWarning && (
                                <div className="space-y-2 rounded-xl border-2 border-amber-400 bg-amber-100 p-4">
                                    <div className="flex items-start gap-2">
                                        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                                        <div className="min-w-0 space-y-2">
                                            <p className="break-words text-sm font-bold text-amber-800">
                                                พบนักเรียน{" "}
                                                {zeroScoreWarning.students.length}{" "}
                                                คนที่คะแนนข้อ 1-9 เป็น 0
                                                ทั้งหมด
                                                กรุณาตรวจสอบอีกครั้งว่าเด็กตั้งใจทำแบบประเมินแล้ว
                                            </p>
                                            <ul className="space-y-1 text-xs text-amber-800">
                                                {zeroScoreWarning.students.map(
                                                    (student) => (
                                                        <li
                                                            key={student.rowKey}
                                                            className="break-words"
                                                        >
                                                            {student.studentId ||
                                                                "-"}{" "}
                                                            -{" "}
                                                            {student.fullName}{" "}
                                                            ({student.class})
                                                        </li>
                                                    ),
                                                )}
                                            </ul>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                        <div className="flex flex-wrap justify-end gap-2 border-t border-subtle px-4 py-3 sm:gap-3 sm:px-6 sm:py-4">
                            <Button
                                type="button"
                                onClick={handleCancelConfirm}
                                variant="secondary"
                                size="sm"
                                className="min-h-11 flex-1 px-3 py-2 sm:flex-none sm:px-5 lg:min-h-0"
                            >
                                กลับไปแก้ไข
                            </Button>
                            <Button
                                type="button"
                                onClick={handleConfirm}
                                disabled={!canSave || isLoading}
                                aria-busy={isLoading}
                                variant="primary"
                                size="sm"
                                className="min-h-11 flex-1 px-3 py-2 sm:flex-none sm:px-5 lg:min-h-0"
                            >
                                ยืนยันนำเข้าข้อมูล
                            </Button>
                        </div>
                    </div>
                </div>,
                document.body,
            )}

            {/* Main Action Buttons */}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <Button
                    ref={cancelRef}
                    type="button"
                    onClick={onCancel}
                    disabled={isLoading}
                    variant="secondary"
                    size="lg"
                    className="px-8"
                >
                    ยกเลิก
                </Button>
                <Button
                    type="button"
                    onClick={handleSaveClick}
                    disabled={!canSave || isLoading}
                    aria-busy={isLoading && !showConfirm}
                    variant="primary"
                    size="lg"
                    className="px-8"
                >
                    {isLoading && !showConfirm ? (
                        <>
                            <ButtonSpinner className="size-5" />
                            กำลังนำเข้า…
                        </>
                    ) : (
                        <>
                            <span>ตรวจสอบและนำเข้า</span>
                            <span className="bg-black/10 px-2 py-0.5 rounded-lg text-sm">
                                {studentCount} คน
                            </span>
                        </>
                    )}
                </Button>
            </div>
        </div>
    );
}
