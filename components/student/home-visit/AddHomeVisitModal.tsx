"use client";

import { BrandIcon } from "@/components/ui/BrandIcon";
import { useId, useRef, useState, type ReactElement } from "react";
import { CareDialog } from "@/components/ui/CareDialog";
import {
    AlertTriangle,
    Info,
    Save,
    Camera,
    X,
} from "lucide-react";
import { createHomeVisit } from "@/lib/actions/home-visit.actions";
import type { HomeVisitPhotoData } from "@/lib/actions/home-visit.actions";
import type { CreateHomeVisitInput } from "@/lib/validations/home-visit.validation";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import { HomeVisitPhotoUploader } from "./HomeVisitPhotoUploader";
import { toast } from "sonner";
import { Button, ButtonSpinner } from "@/components/ui/Button";

interface AddHomeVisitModalProps {
    studentId: string;
    academicYearId?: string;
    onClose: () => void;
    onRefresh: () => void;
    onRecover: () => void;
}

type ModalStep = "form" | "photos";

/** A sent request whose outcome is unknown. Kept in memory only. */
interface UnresolvedRequest {
    request: CreateHomeVisitInput;
    canRetry: boolean;
}

export function AddHomeVisitModal({
    studentId,
    academicYearId,
    onClose,
    onRefresh,
    onRecover,
}: AddHomeVisitModalProps): ReactElement {
    const [step, setStep] = useState<ModalStep>("form");
    const titleId = useId();
    const form = useRef<HTMLFormElement>(null);
    const submitLock = useRef(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const retryLock = useRef(false);
    const [unresolved, setUnresolved] = useState<UnresolvedRequest | null>(null);
    const isResultUnconfirmed = unresolved !== null;
    const photoPending = useRef(false);
    const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [createdVisitId, setCreatedVisitId] = useState<string | null>(null);
    const [photos, setPhotos] = useState<HomeVisitPhotoData[]>([]);

    const [initialDate] = useState(() => new Date().toISOString().split("T")[0]);
    const [formData, setFormData] = useState({
        visitDate: initialDate,
        description: "",
        nextScheduledDate: "",
    });

    const handleSubmit = async (e: React.FormEvent): Promise<void> => {
        e.preventDefault();
        if (submitLock.current || createdVisitId) return;

        let request: CreateHomeVisitInput;
        try {
            request = {
                idempotencyKey: crypto.randomUUID(),
                studentId,
                academicYearId,
                visitDate: new Date(formData.visitDate),
                description: formData.description,
                nextScheduledDate: formData.nextScheduledDate
                    ? new Date(formData.nextScheduledDate)
                    : undefined,
            };
        } catch {
            setError("เริ่มบันทึกไม่ได้ กรุณาลองใหม่");
            return;
        }
        submitLock.current = true;
        await sendRequest(request, false);
    };

    const handleRetry = async (): Promise<void> => {
        if (!unresolved?.canRetry || retryLock.current) return;
        retryLock.current = true;
        await sendRequest(unresolved.request, true);
        retryLock.current = false;
    };

    // submitLock stays held once the outcome is uncertain, so the form can only
    // resend the original request and never start a second one.
    const sendRequest = async (
        request: CreateHomeVisitInput,
        isRetry: boolean,
    ): Promise<void> => {
        setIsSubmitting(true);
        setError(null);
        try {
            const result = await createHomeVisit(request);
            if (!form.current?.isConnected) return;

            if (result?.status === "success" &&
                typeof result.visitId === "string" && result.visitId.trim()) {
                setUnresolved(null);
                setPhotos(result.photos ?? []);
                setCreatedVisitId(result.visitId);
                setStep("photos");
                toast.success(result.replayed
                    ? "ยืนยันว่าบันทึกการเยี่ยมบ้านเดิมสำเร็จแล้ว"
                    : "บันทึกข้อมูลการเยี่ยมบ้านเรียบร้อยแล้ว");
                return;
            }
            if (result?.status === "conflict" || result?.status === "unavailable") {
                setUnresolved({ request, canRetry: false });
                setError(result.message);
                return;
            }
            if (result?.status === "rejected" && typeof result.message === "string") {
                setError(result.message || "เกิดข้อผิดพลาด");
                // Rejecting a retry says nothing about the earlier attempt.
                if (!isRetry) submitLock.current = false;
                return;
            }
            showUnconfirmedResult(request);
        } catch {
            if (form.current?.isConnected) showUnconfirmedResult(request);
        } finally {
            setIsSubmitting(false);
        }
    };

    const showUnconfirmedResult = (request: CreateHomeVisitInput): void => {
        setUnresolved({ request, canRetry: true });
        setError("ยังยืนยันผลไม่ได้ ระบบอาจบันทึกแล้ว กดลองส่งคำขอเดิมเพื่อยืนยันผลโดยไม่สร้างรายการซ้ำ หรือกลับไปตรวจสอบรายการล่าสุดก่อนสร้างรายการใหม่");
    };

    const handleDone = () => {
        if (photoPending.current) return;
        toast.success("บันทึกการเยี่ยมบ้านเสร็จสิ้น");
        onRefresh();
        onClose();
    };

    const handleModalClose = () => {
        if (retryLock.current) return;
        if (step === "form" && submitLock.current && !isResultUnconfirmed) return;
        if (photoPending.current) {
            toast.info("กำลังอัปโหลดรูปภาพ กรุณารอสักครู่");
            return;
        }

        if (isResultUnconfirmed) {
            onRecover();
            return;
        }
        // A confirmed visit is available for photo upload from its card.
        if (step === "photos" && createdVisitId) {
            onRefresh();
        }
        onClose();
    };

    return (
        <CareDialog
            className="care-dialog-form w-full sm:max-w-2xl open:flex flex-col overflow-hidden rounded-3xl border border-surface/60 bg-surface/95 text-heading shadow-dialog-large motion-safe:animate-fade-in-up"
            aria-labelledby={titleId}
            onDismiss={handleModalClose}
            dismissOnEscape={isResultUnconfirmed || !(step === "form" && (formData.description || formData.nextScheduledDate || formData.visitDate !== initialDate))}
        >
            <div className="border-b border-subtle bg-surface px-4 py-3 sm:px-8 sm:py-6">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3
                            id={titleId}
                            className="flex items-center gap-3 text-xl font-bold text-heading sm:text-2xl"
                        >
                            {step === "form" ? (
                                <>
                                    <BrandIcon name="home-visit" variant="brand" size={24} />
                                    เพิ่มบันทึกการเยี่ยมบ้าน
                                </>
                            ) : (
                                <>
                                    <Camera className="w-6 h-6 text-emerald-600" />
                                    เพิ่มรูปภาพ
                                </>
                            )}
                        </h3>
                        <p className="mt-1 text-sm text-muted-on-tint">
                            {step === "form"
                                ? "บันทึกรายละเอียดการเยี่ยมบ้านก่อนอัปโหลดรูปภาพ"
                                : "อัปโหลดรูปภาพประกอบการเยี่ยมบ้าน (สูงสุด 5 รูป)"}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={handleModalClose}
                        disabled={isSubmitting || isUploadingPhotos}
                        className="ui-button ui-button--secondary inline-flex h-11 w-11 shrink-0 lg:h-9 lg:w-9 items-center justify-center rounded-xl border transition-colors"
                        aria-label="ปิดหน้าต่าง"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
            </div>

            {step === "form" ? (
                <form
                    ref={form}
                    onSubmit={handleSubmit}
                    className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-4 sm:p-8"
                >
                    <div>
                        <label
                            htmlFor={`${titleId}-visitDate`}
                            className="block text-sm font-bold text-body mb-2"
                        >
                            วันที่เยี่ยมบ้าน{" "}
                            <span className="text-emerald-500">*</span>
                        </label>
                        <input
                            disabled={isSubmitting || isResultUnconfirmed}
                            type="date"
                            id={`${titleId}-visitDate`}
                            name="visitDate"
                            autoComplete="off"
                            required
                            value={formData.visitDate}
                            onChange={(e) =>
                                setFormData({
                                    ...formData,
                                    visitDate: e.target.value,
                                })
                            }
                            className="w-full px-4 py-3 bg-canvas border border-control rounded-xl focus:ring-4 focus:ring-focus focus:border-focus focus:bg-surface transition-base outline-none font-medium"
                        />
                    </div>

                    <div>
                        <label
                            htmlFor={`${titleId}-description`}
                            className="block text-sm font-bold text-body mb-2"
                        >
                            รายละเอียดการเยี่ยมบ้าน{" "}
                            <span className="text-emerald-500">*</span>
                        </label>
                        <textarea
                            disabled={isSubmitting || isResultUnconfirmed}
                            id={`${titleId}-description`}
                            name="description"
                            autoComplete="off"
                            required
                            rows={4}
                            maxLength={INPUT_LIMITS.homeVisit.description}
                            placeholder="บันทึกรายละเอียดการเยี่ยมบ้าน สภาพแวดล้อม ข้อสังเกต…"
                            value={formData.description}
                            onChange={(e) =>
                                setFormData({
                                    ...formData,
                                    description: e.target.value,
                                })
                            }
                            className="w-full px-4 py-3 bg-canvas border border-control rounded-xl focus:ring-4 focus:ring-focus focus:border-focus focus:bg-surface transition-base resize-none outline-none font-medium"
                        />
                        <p className="text-xs text-muted-on-tint mt-2 flex items-center gap-1">
                            <Info className="w-4 h-4 text-muted-on-tint shrink-0" />
                            ระบุสภาพที่อยู่อาศัย สภาพแวดล้อม
                            และข้อสังเกตจากการเยี่ยมบ้าน
                        </p>
                    </div>

                    <div>
                        <label
                            htmlFor={`${titleId}-nextScheduledDate`}
                            className="block text-sm font-bold text-body mb-2"
                        >
                            นัดเยี่ยมครั้งถัดไป{" "}
                            <span className="text-muted-on-tint font-normal text-xs">
                                (ไม่บังคับ)
                            </span>
                        </label>
                        <input
                            disabled={isSubmitting || isResultUnconfirmed}
                            type="date"
                            id={`${titleId}-nextScheduledDate`}
                            name="nextScheduledDate"
                            autoComplete="off"
                            value={formData.nextScheduledDate}
                            onChange={(e) =>
                                setFormData({
                                    ...formData,
                                    nextScheduledDate: e.target.value,
                                })
                            }
                            className="w-full px-4 py-3 bg-canvas border border-control rounded-xl focus:ring-4 focus:ring-focus focus:border-focus focus:bg-surface transition-base outline-none font-medium"
                        />
                    </div>

                    {error && (
                        <div role="alert" className="bg-orange-50 border border-orange-200 rounded-xl p-4 flex items-center gap-2 text-orange-700">
                            <AlertTriangle className="w-5 h-5 text-orange-600 shrink-0" />
                            <p className="text-sm font-medium">{error}</p>
                        </div>
                    )}

                    <div className="flex flex-wrap gap-3 pt-4 border-t border-subtle sm:gap-4">
                        <Button
                            ref={isResultUnconfirmed ? (button) => { button?.focus(); } : undefined}
                            type="button"
                            onClick={handleModalClose}
                            disabled={isSubmitting}
                            variant="secondary"
                            size="lg"
                            className="flex-1"
                        >
                            {isResultUnconfirmed ? "กลับไปตรวจสอบรายการ" : "ยกเลิก"}
                        </Button>
                        {unresolved?.canRetry && (
                            <Button
                                type="button"
                                onClick={handleRetry}
                                disabled={isSubmitting}
                                aria-busy={isSubmitting}
                                variant="primary"
                                size="lg"
                                className="flex-1"
                            >
                                {isSubmitting && <ButtonSpinner className="size-5" />}
                                {isSubmitting ? "กำลังตรวจสอบ…" : "ลองส่งคำขอเดิม"}
                            </Button>
                        )}
                        {!isResultUnconfirmed && (
                            <Button
                                type="submit"
                                disabled={isSubmitting}
                                aria-busy={isSubmitting}
                                variant="primary"
                                size="lg"
                                className="flex-1"
                            >
                                {isSubmitting ? (
                                    <>
                                        <ButtonSpinner className="size-5" />
                                        กำลังบันทึก…
                                    </>
                                ) : (
                                    <>
                                        <Save className="w-5 h-5" />
                                        บันทึกและเพิ่มรูปภาพ
                                    </>
                                )}
                            </Button>
                        )}
                    </div>
                </form>
            ) : (
                <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-4 sm:p-8">
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                        <p className="text-sm text-emerald-700 font-medium">
                            บันทึกข้อมูลเรียบร้อยแล้ว
                            เพิ่มรูปภาพการเยี่ยมบ้านได้สูงสุด 5 รูป
                        </p>
                    </div>

                    {createdVisitId && (
                        <HomeVisitPhotoUploader
                            homeVisitId={createdVisitId}
                            photos={photos}
                            onPhotosChange={setPhotos}
                            onPendingChange={(pending) => {
                                photoPending.current = pending;
                                setIsUploadingPhotos(pending);
                            }}
                        />
                    )}

                    <div className="flex flex-wrap gap-3 pt-4 border-t border-subtle sm:gap-4">
                        <Button
                            type="button"
                            onClick={handleDone}
                            disabled={isUploadingPhotos}
                            variant="primary"
                            size="lg"
                            fullWidth
                        >
                            เสร็จสิ้น
                        </Button>
                    </div>
                </div>
            )}
        </CareDialog>
    );
}
