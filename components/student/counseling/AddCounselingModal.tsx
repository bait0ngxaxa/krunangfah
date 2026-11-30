"use client";

import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import { CareDialog } from "@/components/ui/CareDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
    MessageCircle,
    AlertTriangle,
    Info,
    Loader2,
    Save,
    X,
    CalendarDays,
    User,
    FileText,
} from "lucide-react";
import { createCounselingSession } from "@/lib/actions/counseling.actions";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import {
    COUNSELING_CREATE_UNKNOWN_MESSAGE,
    type CounselingSessionInput,
} from "@/lib/validations/counseling.validation";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";

interface AddCounselingModalProps {
    studentId: string;
    academicYearId?: string;
    onClose: () => void;
    onSuccess: () => void;
    onAbandon: () => void;
}

type Submission =
    | { kind: "draft" }
    | { kind: "rejected"; message: string }
    | { kind: "pending"; request: CounselingSessionInput }
    | { kind: "unresolved" | "replay-rejected" | "consumed"; request: CounselingSessionInput; message: string }
    | { kind: "finished" };

function isSameContext(
    request: CounselingSessionInput,
    studentId: string,
    academicYearId: string | undefined,
): boolean {
    return request.studentId === studentId && request.academicYearId === academicYearId;
}

export function AddCounselingModal({
    studentId,
    academicYearId,
    onClose,
    onSuccess,
    onAbandon,
}: AddCounselingModalProps): ReactElement {
    const titleId = useId();
    const form = useRef<HTMLFormElement>(null);
    const submitButton = useRef<HTMLButtonElement>(null);
    const cancelButton = useRef<HTMLButtonElement>(null);
    const [submission, setSubmission] = useState<Submission>({ kind: "draft" });
    const currentSubmission = useRef(submission);
    const [confirmAbandon, setConfirmAbandon] = useState(false);

    const [initialDate] = useState(() => new Date().toISOString().split("T")[0]);
    const [formData, setFormData] = useState({
        sessionDate: initialDate,
        counselorName: "",
        summary: "",
    });

    const isSubmitting = submission.kind === "pending";
    const hasRequest = "request" in submission;
    const contextChanged = hasRequest && !isSameContext(submission.request, studentId, academicYearId);
    const blocked = submission.kind === "consumed" || contextChanged;
    const error = contextChanged && !isSubmitting
        ? "บริบทของบันทึกเปลี่ยนแล้ว กรุณากลับไปที่บริบทเดิมหรือละทิ้งคำขอ"
        : "message" in submission ? submission.message : null;

    useEffect(() => {
        if (hasRequest && !isSubmitting) {
            (blocked ? cancelButton : submitButton).current?.focus();
        }
    }, [blocked, hasRequest, isSubmitting]);

    const transition = (next: Submission): void => {
        // Lock synchronously before React commits the pending state.
        currentSubmission.current = next;
        setSubmission(next);
    };

    const handleSubmit = async (e: React.FormEvent): Promise<void> => {
        e.preventDefault();
        const current = currentSubmission.current;
        if (confirmAbandon || current.kind === "pending" ||
            current.kind === "consumed" || current.kind === "finished") return;
        const replay = "request" in current;
        if (replay && !isSameContext(current.request, studentId, academicYearId)) return;

        let request: CounselingSessionInput;
        try {
            request = replay ? current.request : {
                idempotencyKey: crypto.randomUUID(),
                studentId,
                academicYearId,
                sessionDate: new Date(formData.sessionDate),
                counselorName: formData.counselorName,
                summary: formData.summary,
            };
        } catch {
            transition({ kind: "rejected", message: "เริ่มบันทึกไม่ได้ กรุณาลองใหม่" });
            return;
        }

        transition({ kind: "pending", request });
        let result: Awaited<ReturnType<typeof createCounselingSession>>;
        try {
            result = await createCounselingSession(request);
        } catch {
            if (form.current?.isConnected) {
                transition({ kind: "unresolved", request, message: COUNSELING_CREATE_UNKNOWN_MESSAGE });
            }
            return;
        }
        if (!form.current?.isConnected) return;

        if (result.success) {
            transition({ kind: "finished" });
            toast.success(result.replayed
                ? "ยืนยันว่าบันทึกคำปรึกษาเดิมสำเร็จแล้ว"
                : "บันทึกข้อมูลการพูดคุยเรียบร้อยแล้ว");
            onSuccess();
            onClose();
            return;
        }

        const { outcome, message } = result;
        if (outcome === "conflict" || outcome === "unavailable") {
            transition({ kind: "consumed", request, message });
        } else if (outcome === "unknown") {
            transition({ kind: "unresolved", request, message });
        } else if (replay) {
            // A rejection of this attempt says nothing about the earlier commit.
            transition({ kind: "replay-rejected", request, message });
        } else {
            transition({ kind: "rejected", message });
        }
    };

    const dismiss = (): void => {
        const current = currentSubmission.current;
        if (current.kind === "pending" || current.kind === "finished") return;
        if ("request" in current) {
            setConfirmAbandon(true);
        } else {
            onClose();
        }
    };

    return (
        <CareDialog
            className="care-dialog-form w-full sm:max-w-2xl open:flex flex-col overflow-hidden rounded-3xl border border-white/60 bg-white/95 text-gray-900 shadow-[0_30px_80px_-24px_rgba(15,23,42,0.65)] motion-safe:animate-fade-in-up"
            aria-labelledby={titleId}
            onDismiss={dismiss}
            dismissOnEscape={!(formData.counselorName || formData.summary || formData.sessionDate !== initialDate)}
        >
            <div className="border-b border-gray-200 bg-white px-4 py-3 sm:px-8 sm:py-6">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3
                            id={titleId}
                            className="flex items-center gap-3 text-xl font-bold text-gray-900 sm:text-2xl"
                        >
                            <MessageCircle className="h-6 w-6 text-emerald-600" />
                            เพิ่มบันทึกการให้คำปรึกษา
                        </h3>
                        <p className="mt-1 text-sm text-gray-500">
                            บันทึกรายละเอียดการพูดคุยเพื่อติดตามความคืบหน้าของนักเรียน
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={dismiss}
                        disabled={isSubmitting}
                        className="inline-flex h-11 w-11 shrink-0 lg:h-9 lg:w-9 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-50"
                        aria-label="ปิดหน้าต่าง"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
            </div>

            <form
                ref={form}
                onSubmit={handleSubmit}
                className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-8"
            >
                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                    <label
                        htmlFor={`${titleId}-sessionDate`}
                        className="mb-2 inline-flex items-center gap-1.5 text-sm font-bold text-gray-700"
                    >
                        <CalendarDays className="h-4 w-4 text-emerald-600" />
                        วันที่ <span className="text-emerald-500">*</span>
                    </label>
                    <input
                        disabled={isSubmitting}
                        readOnly={hasRequest}
                        type="date"
                        id={`${titleId}-sessionDate`}
                        name="sessionDate"
                        autoComplete="off"
                        required
                        value={formData.sessionDate}
                        onChange={(e) =>
                            setFormData({
                                ...formData,
                                sessionDate: e.target.value,
                            })
                        }
                        className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 font-medium text-gray-800 outline-none transition-base hover:border-emerald-300 focus:border-emerald-400 focus:bg-white focus:ring-4 focus:ring-emerald-100"
                    />
                </div>

                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                    <label
                        htmlFor={`${titleId}-counselorName`}
                        className="mb-2 inline-flex items-center gap-1.5 text-sm font-bold text-gray-700"
                    >
                        <User className="h-4 w-4 text-emerald-600" />
                        ครูที่พูดคุย{" "}
                        <span className="text-emerald-500">*</span>
                    </label>
                    <input
                        disabled={isSubmitting}
                        readOnly={hasRequest}
                        type="text"
                        id={`${titleId}-counselorName`}
                        name="counselorName"
                        autoComplete="name"
                        required
                        maxLength={INPUT_LIMITS.counseling.counselorName}
                        placeholder="ระบุชื่อครูที่พูดคุย"
                        value={formData.counselorName}
                        onChange={(e) =>
                            setFormData({
                                ...formData,
                                counselorName: e.target.value,
                            })
                        }
                        className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 font-medium text-gray-800 outline-none transition-base hover:border-emerald-300 focus:border-emerald-400 focus:bg-white focus:ring-4 focus:ring-emerald-100"
                    />
                </div>

                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                    <label
                        htmlFor={`${titleId}-summary`}
                        className="mb-2 inline-flex items-center gap-1.5 text-sm font-bold text-gray-700"
                    >
                        <FileText className="h-4 w-4 text-emerald-600" />
                        สรุปประเด็นที่พูดคุย{" "}
                        <span className="text-emerald-500">*</span>
                    </label>
                    <textarea
                        disabled={isSubmitting}
                        readOnly={hasRequest}
                        id={`${titleId}-summary`}
                        name="summary"
                        autoComplete="off"
                        required
                        rows={4}
                        maxLength={INPUT_LIMITS.counseling.summary}
                        placeholder="บันทึกสรุปประเด็นที่พูดคุย…"
                        value={formData.summary}
                        onChange={(e) =>
                            setFormData({
                                ...formData,
                                summary: e.target.value,
                            })
                        }
                        className="w-full resize-none rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 font-medium text-gray-800 outline-none transition-base hover:border-emerald-300 focus:border-emerald-400 focus:bg-white focus:ring-4 focus:ring-emerald-100"
                    />
                    <div className="mt-2 flex items-start justify-between gap-2">
                        <p className="flex items-center gap-1 text-xs text-gray-500">
                            <Info className="h-4 w-4 shrink-0 text-gray-400" />
                            ระบุปัญหาที่พบและแนวทางช่วยเหลือที่ตกลงร่วมกัน
                        </p>
                        <span className="shrink-0 text-xs font-medium text-gray-400">
                            {formData.summary.length} ตัวอักษร
                        </span>
                    </div>
                </div>

                <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-700">
                    <span className="font-semibold">คำแนะนำ:</span>{" "}
                    เขียนสรุปให้กระชับและระบุ action ที่จะติดตามในการนัดครั้งถัดไป
                </div>

                {error && (
                    <div role="alert" className="flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 p-4 text-orange-700">
                        <AlertTriangle className="h-5 w-5 shrink-0 text-orange-600" />
                        <p className="text-sm font-medium">{error}</p>
                    </div>
                )}

                <div className="flex gap-4 border-t border-gray-100 pt-4">
                    <Button
                        ref={cancelButton}
                        type="button"
                        onClick={dismiss}
                        disabled={isSubmitting}
                        variant="secondary"
                        size="lg"
                        className="flex-1"
                    >
                        {blocked ? "ละทิ้งคำขอนี้" : "ยกเลิก"}
                    </Button>
                    <Button
                        ref={submitButton}
                        type="submit"
                        disabled={isSubmitting || blocked || submission.kind === "finished"}
                        variant="primary"
                        size="lg"
                        className="flex-1"
                    >
                        {isSubmitting ? (
                            <>
                                <Loader2 className="h-5 w-5 motion-safe:animate-spin" />
                                กำลังบันทึก…
                            </>
                        ) : (
                            <>
                                <Save className="h-5 w-5" />
                                {hasRequest ? "ลองส่งคำขอเดิม" : "บันทึกข้อมูล"}
                            </>
                        )}
                    </Button>
                </div>
            </form>
            <ConfirmDialog
                care
                isOpen={confirmAbandon}
                title="ละทิ้งคำขอนี้หรือไม่"
                message="คำขอนี้อาจบันทึกสำเร็จแล้ว กรุณาตรวจสอบรายการล่าสุดก่อนสร้างบันทึกใหม่"
                confirmLabel="ละทิ้งคำขอ"
                cancelLabel="กลับไปที่ฟอร์ม"
                onCancel={() => setConfirmAbandon(false)}
                onConfirm={() => {
                    transition({ kind: "finished" });
                    onClose();
                    onAbandon();
                }}
            />
        </CareDialog>
    );
}
