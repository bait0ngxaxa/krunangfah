"use client";

import { useCallback, useId, useRef, useState, type ReactElement, useEffect } from "react";
import { CareDialog } from "@/components/ui/CareDialog";
import {
    UserCheck,
    AlertTriangle,
    Loader2,
    Send,
    Users,
    X,
} from "lucide-react";
import {
    getTeachersForReferral,
    createStudentReferral,
} from "@/lib/actions/referral.actions";
import { toast } from "sonner";
import type { TeacherPickerOption } from "@/types/referral.types";
import { Button } from "@/components/ui/Button";
import { QueryErrorState } from "@/components/ui/QueryErrorState";

interface TeacherReferralModalProps {
    studentId: string;
    studentName: string;
    onClose: () => void;
    onSuccess: () => void;
}

export function TeacherReferralModal({
    studentId,
    studentName,
    onClose,
    onSuccess,
}: TeacherReferralModalProps): ReactElement {
    const titleId = useId();
    const form = useRef<HTMLFormElement>(null);
    const submitLock = useRef(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const loadingTeachers = useRef(false);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [queryDenied, setQueryDenied] = useState(false);
    const [queryError, setQueryError] = useState<{
        requestId?: string;
        message?: string;
    } | null>(null);
    const [teachers, setTeachers] = useState<TeacherPickerOption[]>([]);
    const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(
        null,
    );

    const applyTeacherResult = useCallback(
        (result: Awaited<ReturnType<typeof getTeachersForReferral>>): void => {
            if (result.status === "transient_error") {
                setTeachers([]);
                setQueryError({
                    requestId: result.requestId,
                    message: result.message,
                });
                return;
            }
            if (result.status === "forbidden" || result.status === "not_found") {
                setTeachers([]);
                setQueryDenied(true);
                return;
            }
            setTeachers(result.data);
        },
        [],
    );

    const loadTeachers = useCallback(async (): Promise<void> => {
        if (loadingTeachers.current) return;
        loadingTeachers.current = true;
        setError(null);
        setIsLoading(true);
        setQueryError(null);
        try {
            applyTeacherResult(await getTeachersForReferral());
        } catch {
            setTeachers([]);
            setQueryError({ message: "ไม่สามารถโหลดรายชื่อครูได้" });
        } finally {
            loadingTeachers.current = false;
            setIsLoading(false);
        }
    }, [applyTeacherResult]);

    // Fetch teacher options once per modal open.
    useEffect(() => {
        let cancelled = false;

        async function loadInitialTeachers(): Promise<void> {
            try {
                const result = await getTeachersForReferral();
                if (!cancelled) applyTeacherResult(result);
            } catch {
                if (!cancelled) {
                    setTeachers([]);
                    setQueryError({ message: "ไม่สามารถโหลดรายชื่อครูได้" });
                }
            } finally {
                if (!cancelled) setIsLoading(false);
            }
        }

        void loadInitialTeachers();
        return () => {
            cancelled = true;
        };
    }, [applyTeacherResult]);

    const handleSubmit = async (e: React.FormEvent): Promise<void> => {
        e.preventDefault();
        if (submitLock.current || isLoading || queryError || queryDenied) return;
        setError(null);

        if (!selectedTeacherId) {
            setError("กรุณาเลือกครูที่ต้องการส่งต่อ");
            return;
        }

        submitLock.current = true;
        setIsSubmitting(true);

        try {
            const result = await createStudentReferral({
                studentId,
                toTeacherUserId: selectedTeacherId,
            });
            if (!form.current?.isConnected) return;

            if (result.success) {
                toast.success(result.message);
                onSuccess();
                onClose();
            } else {
                setError(result.message);
            }
        } catch {
            setError("เกิดข้อผิดพลาดในการส่งต่อนักเรียน กรุณาตรวจสอบรายการล่าสุดก่อนส่งอีกครั้ง");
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
            onDismiss={dismiss}
            dismissOnEscape={!(selectedTeacherId)}
        >
            <div className="border-b border-gray-200 bg-white px-4 py-3 sm:px-8 sm:py-6">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3
                            id={titleId}
                            className="flex items-center gap-3 text-xl font-bold text-gray-900 sm:text-2xl"
                        >
                            <UserCheck className="w-6 h-6 text-emerald-600" />
                            ส่งต่อนักเรียน
                        </h3>
                        <p className="mt-1 text-sm text-gray-500">
                            {studentName}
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
                className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-4 sm:p-8"
            >
                {error && (
                    <div role="alert" className="bg-orange-50 border border-orange-200 rounded-xl p-4 flex items-center gap-2 text-orange-700">
                        <AlertTriangle className="w-5 h-5 shrink-0 text-orange-600" />
                        <p className="text-sm font-medium">{error}</p>
                    </div>
                )}

                <div className="space-y-3">
                    <label className="block text-sm font-bold text-gray-700 mb-3">
                        เลือกครูที่ต้องการส่งต่อ
                    </label>

                    {isLoading ? (
                        <div className="flex items-center justify-center py-8 text-gray-400">
                            <Loader2 className="w-6 h-6 motion-safe:animate-spin mr-2" />
                            กำลังโหลดรายชื่อครู…
                        </div>
                    ) : queryError ? (
                        <QueryErrorState
                            requestId={queryError.requestId}
                            message={queryError.message}
                            onRetry={() => void loadTeachers()}
                        />
                    ) : queryDenied ? (
                        <p role="alert" className="text-sm text-orange-700">ไม่มีสิทธิ์เข้าถึงรายชื่อครู</p>
                    ) : teachers.length === 0 ? (
                        <div className="flex flex-col items-center py-8 text-gray-400">
                            <Users className="w-10 h-10 mb-2 opacity-50" />
                            <p className="text-sm font-medium">
                                ไม่พบครูในโรงเรียน
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-2 sm:max-h-[300px] sm:overflow-y-auto sm:pr-1">
                            {teachers.map((teacher) => (
                                <label
                                    key={teacher.userId}
                                    className={`flex items-center gap-4 p-4 rounded-2xl border-2 cursor-pointer transition-base ${
                                        selectedTeacherId === teacher.userId
                                            ? "border-[var(--brand-primary)] bg-cyan-50 shadow-md"
                                            : "border-gray-200 bg-gray-50 hover:border-gray-300"
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="selectedTeacher"
                                        value={teacher.userId}
                                        checked={
                                            selectedTeacherId ===
                                            teacher.userId
                                        }
                                        onChange={() =>
                                            setSelectedTeacherId(
                                                teacher.userId,
                                            )
                                        }
                                        disabled={isSubmitting}
                                        className="w-5 h-5 shrink-0 text-[var(--brand-primary)] accent-[var(--brand-primary)]"
                                    />
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-10 h-10 rounded-xl bg-cyan-100 flex items-center justify-center text-[var(--brand-primary)] font-bold text-sm shrink-0">
                                            {teacher.name.charAt(0)}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="font-bold text-gray-800 wrap-anywhere">
                                                {teacher.name}
                                            </p>
                                        </div>
                                    </div>
                                </label>
                            ))}
                        </div>
                    )}
                </div>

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
                        disabled={isSubmitting || !selectedTeacherId}
                        variant="primary"
                        size="lg"
                        className="flex-1"
                    >
                        {isSubmitting ? (
                            <>
                                <Loader2 className="w-5 h-5 motion-safe:animate-spin" />
                                กำลังส่งต่อ…
                            </>
                        ) : (
                            <>
                                <Send className="w-5 h-5" />
                                ส่งต่อ
                            </>
                        )}
                    </Button>
                </div>
            </form>
        </CareDialog>
    );
}
