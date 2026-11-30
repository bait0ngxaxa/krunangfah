"use client";

import { useId, useRef, useState, type ReactElement } from "react";
import { CareDialog } from "@/components/ui/CareDialog";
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
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";

interface AddCounselingModalProps {
    studentId: string;
    academicYearId?: string;
    onClose: () => void;
    onSuccess: () => void;
}

export function AddCounselingModal({
    studentId,
    academicYearId,
    onClose,
    onSuccess,
}: AddCounselingModalProps): ReactElement {
    const titleId = useId();
    const form = useRef<HTMLFormElement>(null);
    const submitLock = useRef(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [initialDate] = useState(() => new Date().toISOString().split("T")[0]);
    const [formData, setFormData] = useState({
        sessionDate: initialDate,
        counselorName: "",
        summary: "",
    });

    const handleSubmit = async (e: React.FormEvent): Promise<void> => {
        e.preventDefault();
        if (submitLock.current) return;
        submitLock.current = true;
        setIsSubmitting(true);
        setError(null);

        try {
            const result = await createCounselingSession({
                studentId,
                academicYearId,
                sessionDate: new Date(formData.sessionDate),
                counselorName: formData.counselorName,
                summary: formData.summary,
            });
            if (!form.current?.isConnected) return;

            if (result.success) {
                toast.success("บันทึกข้อมูลการพูดคุยเรียบร้อยแล้ว");
                onSuccess();
                onClose();
            } else {
                setError(result.message || "เกิดข้อผิดพลาด");
            }
        } catch (_err) {
            setError("เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาตรวจสอบรายการล่าสุดก่อนส่งอีกครั้ง");
        } finally {
            submitLock.current = false;
            setIsSubmitting(false);
        }
    };

    const dismiss = (): void => {
        if (!submitLock.current) onClose();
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
                        type="button"
                        onClick={dismiss}
                        disabled={isSubmitting}
                        variant="secondary"
                        size="lg"
                        className="flex-1"
                    >
                        ยกเลิก
                    </Button>
                    <Button
                        type="submit"
                        disabled={isSubmitting}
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
                                บันทึกข้อมูล
                            </>
                        )}
                    </Button>
                </div>
            </form>
        </CareDialog>
    );
}
