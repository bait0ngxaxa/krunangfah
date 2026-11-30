"use client";

import { useId, useRef, useState, type ReactElement } from "react";
import { CareDialog } from "@/components/ui/CareDialog";
import {
    Hospital,
    AlertTriangle,
    Loader2,
    Save,
    ClipboardCheck,
    X,
} from "lucide-react";
import { updateHospitalReferral } from "@/lib/actions/hospital-referral.actions";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";

type ReferralOption = "refer" | "follow_up";

interface ReferralFormModalProps {
    phqResultId: string;
    initialStatus: boolean;
    initialHospitalName?: string;
    onClose: () => void;
    onSuccess: () => void;
}

export function ReferralFormModal({
    phqResultId,
    initialStatus,
    initialHospitalName,
    onClose,
    onSuccess,
}: ReferralFormModalProps): ReactElement {
    const titleId = useId();
    const descriptionId = useId();
    const form = useRef<HTMLFormElement>(null);
    const submitLock = useRef(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedOption, setSelectedOption] = useState<ReferralOption>(
        initialStatus ? "refer" : "follow_up",
    );
    const [hospitalName, setHospitalName] = useState(initialHospitalName ?? "");

    const handleSubmit = async (e: React.FormEvent): Promise<void> => {
        e.preventDefault();
        if (submitLock.current) return;
        setError(null);

        const shouldRefer = selectedOption === "refer";

        // Hospital name is required only for the "refer" branch.
        if (shouldRefer && !hospitalName.trim()) {
            setError("กรุณาระบุชื่อโรงพยาบาล");
            return;
        }

        // Avoid write + revalidate churn when user submits unchanged values.
        if (
            shouldRefer === initialStatus &&
            hospitalName.trim() === (initialHospitalName ?? "")
        ) {
            toast.success("บันทึกข้อมูลเรียบร้อยแล้ว");
            onSuccess();
            onClose();
            return;
        }

        submitLock.current = true;
        setIsSubmitting(true);

        try {
            const result = await updateHospitalReferral({
                phqResultId,
                referredToHospital: shouldRefer,
                hospitalName: shouldRefer ? hospitalName.trim() : undefined,
            });
            if (!form.current?.isConnected) return;

            if (result.success) {
                toast.success(
                    shouldRefer
                        ? "บันทึกการส่งต่อโรงพยาบาลแล้ว"
                        : "บันทึกการติดตามต่อแล้ว",
                );
                onSuccess();
                onClose();
            } else {
                setError(result.error || "เกิดข้อผิดพลาด");
            }
        } catch {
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
            className="care-dialog-form w-full sm:max-w-lg open:flex flex-col overflow-hidden rounded-3xl border border-white/60 bg-white/95 text-gray-900 shadow-[0_30px_80px_-24px_rgba(15,23,42,0.65)] motion-safe:animate-fade-in-up"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            onDismiss={dismiss}
            dismissOnEscape={!((selectedOption === "refer") !== initialStatus || hospitalName !== (initialHospitalName ?? ""))}
        >
            <div className="border-b border-gray-200 bg-white px-4 py-3 sm:px-8 sm:py-6">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3
                            id={titleId}
                            className="flex items-center gap-3 text-xl font-bold text-gray-900 sm:text-2xl"
                        >
                            <Hospital
                                className="w-6 h-6 text-emerald-600"
                                aria-hidden="true"
                            />
                            ส่งต่อหรือติดตาม
                        </h3>
                        <p
                            id={descriptionId}
                            className="mt-1 text-sm text-gray-500"
                        >
                            เลือกแนวทางดูแลต่อและบันทึกผลการตัดสินใจ
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={dismiss}
                        disabled={isSubmitting}
                        className="inline-flex h-11 w-11 shrink-0 lg:h-9 lg:w-9 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-50"
                        aria-label="ปิดหน้าต่าง"
                    >
                        <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>
            </div>

            <form
                ref={form}
                onSubmit={handleSubmit}
                className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-4 sm:p-8"
            >
                <div className="space-y-3">
                    <label className="block text-sm font-bold text-gray-700 mb-3">
                        เลือกการดำเนินการ
                    </label>

                    <label
                        className={`flex items-center gap-4 p-4 rounded-2xl border-2 cursor-pointer transition-base ${
                            selectedOption === "refer"
                                ? "border-emerald-400 bg-emerald-50 shadow-md"
                                : "border-gray-200 bg-gray-50 hover:border-gray-300"
                        }`}
                    >
                        <input
                            disabled={isSubmitting}
                            type="radio"
                            name="referralOption"
                            value="refer"
                            checked={selectedOption === "refer"}
                            onChange={() => setSelectedOption("refer")}
                            className="w-5 h-5 text-emerald-500 accent-emerald-500"
                        />
                        <div className="flex items-center gap-3">
                            <Hospital
                                className={`w-6 h-6 shrink-0 ${
                                    selectedOption === "refer"
                                        ? "text-emerald-500"
                                        : "text-gray-400"
                                }`}
                                aria-hidden="true"
                            />
                            <div>
                                <p className="font-bold text-gray-800">
                                    ส่งต่อโรงพยาบาล
                                </p>
                                <p className="text-sm text-gray-500">
                                    ส่งต่อนักเรียนไปรับการดูแลจากผู้เชี่ยวชาญ
                                </p>
                            </div>
                        </div>
                    </label>

                    {selectedOption === "refer" && (
                        <div className="ml-9 pl-4 border-l-2 border-emerald-200">
                            <label
                                htmlFor={`${titleId}-hospitalName`}
                                className="block text-sm font-bold text-gray-700 mb-2"
                            >
                                ชื่อโรงพยาบาล{" "}
                                <span className="text-emerald-500">*</span>
                            </label>
                            <input
                                disabled={isSubmitting}
                                id={`${titleId}-hospitalName`}
                                type="text"
                                name="hospitalName"
                                autoComplete="organization"
                                value={hospitalName}
                                onChange={(e) =>
                                    setHospitalName(e.target.value)
                                }
                                placeholder="เช่น โรงพยาบาลศิริราช"
                                maxLength={
                                    INPUT_LIMITS.hospitalReferral
                                        .hospitalName
                                }
                                aria-invalid={Boolean(error)}
                                className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 outline-none transition-base text-gray-800 placeholder:text-gray-400"
                            />
                        </div>
                    )}

                    <label
                        className={`flex items-center gap-4 p-4 rounded-2xl border-2 cursor-pointer transition-base ${
                            selectedOption === "follow_up"
                                ? "border-blue-400 bg-blue-50 shadow-md"
                                : "border-gray-200 bg-gray-50 hover:border-gray-300"
                        }`}
                    >
                        <input
                            disabled={isSubmitting}
                            type="radio"
                            name="referralOption"
                            value="follow_up"
                            checked={selectedOption === "follow_up"}
                            onChange={() => setSelectedOption("follow_up")}
                            className="w-5 h-5 text-blue-500 accent-blue-500"
                        />
                        <div className="flex items-center gap-3">
                            <ClipboardCheck
                                className={`w-6 h-6 shrink-0 ${
                                    selectedOption === "follow_up"
                                        ? "text-blue-500"
                                        : "text-gray-400"
                                }`}
                                aria-hidden="true"
                            />
                            <div>
                                <p className="font-bold text-gray-800">
                                    ติดตามต่อ
                                </p>
                                <p className="text-sm text-gray-500">
                                    ติดตามดูแลนักเรียนต่อเนื่องโดยครู
                                </p>
                            </div>
                        </div>
                    </label>
                </div>

                {error && (
                    <div
                        className="bg-orange-50 border border-orange-200 rounded-xl p-4 flex items-center gap-2 text-orange-700"
                        role="alert"
                    >
                        <AlertTriangle
                            className="w-5 h-5 text-orange-600 shrink-0"
                            aria-hidden="true"
                        />
                        <p className="text-sm font-medium">{error}</p>
                    </div>
                )}

                <div className="flex flex-wrap gap-3 pt-4 border-t border-gray-100 sm:gap-4">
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
                        variant="primary"
                        size="lg"
                        className="flex-1"
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? (
                            <>
                                <Loader2 className="w-5 h-5 motion-safe:animate-spin" aria-hidden="true" />
                                กำลังบันทึก…
                            </>
                        ) : (
                            <>
                                <Save className="w-5 h-5" aria-hidden="true" />
                                บันทึก
                            </>
                        )}
                    </Button>
                </div>
            </form>
        </CareDialog>
    );
}
