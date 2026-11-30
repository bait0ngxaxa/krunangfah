"use client";

import { useEffect, useRef, useState, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import {
    ClipboardCheck,
    Check,
    Loader2,
    ArrowRight,
    Brain,
    Globe,
} from "lucide-react";
import { BackButton } from "@/components/ui/BackButton";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import { toast } from "sonner";
import { submitTeacherAssessment } from "@/lib/actions/activity";
import {
    getWorkspaceColorConfig,
    getAssessmentColors,
} from "./ActivityWorkspace/constants";
import {
    studentHelpEncouragementRoute,
    studentRoute,
    type CareReturnContext,
} from "@/lib/constants/student-routes";

interface TeacherAssessmentFormProps {
    studentId: string;
    studentName: string;
    activityProgressId: string;
    activityNumber: number;
    activityTitle: string;
    riskLevel: "orange" | "yellow" | "green";
    phqResultId?: string;
    returnContext?: CareReturnContext;
}

export function TeacherAssessmentForm({
    studentId,
    studentName,
    activityProgressId,
    activityNumber,
    activityTitle,
    riskLevel,
    phqResultId,
    returnContext,
}: TeacherAssessmentFormProps): ReactElement {
    const router = useRouter();
    const config = getWorkspaceColorConfig(riskLevel);
    const assessmentColors = getAssessmentColors(riskLevel);

    const [internalProblems, setInternalProblems] = useState("");
    const [externalProblems, setExternalProblems] = useState("");
    const [problemType, setProblemType] = useState<
        "internal" | "external" | null
    >(null);
    const [submitting, setSubmitting] = useState(false);
    const submitLockRef = useRef(false);
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const canSubmit =
        internalProblems.trim() && externalProblems.trim() && problemType;

    const handleSubmit = async (): Promise<void> => {
        if (!canSubmit || submitLockRef.current) return;

        const submittedAssessment = { internalProblems, externalProblems, problemType };
        submitLockRef.current = true;
        setSubmitting(true);
        let navigated = false;
        try {
            const result = await submitTeacherAssessment(activityProgressId, submittedAssessment);

            if (!mounted.current) return;
            if (result.success) {
                // Redirect to encouragement page with problem type and activity number
                const phqParam = phqResultId
                    ? phqResultId
                    : undefined;
                router.push(
                    studentHelpEncouragementRoute(studentId, activityNumber, {
                        type: submittedAssessment.problemType,
                        phqResultId: phqParam,
                    }, returnContext),
                );
                navigated = true;
            } else {
                toast.error(result.error || "เกิดข้อผิดพลาด");
            }
        } catch {
            if (mounted.current) toast.error("เกิดข้อผิดพลาดในการบันทึก");
        } finally {
            if (mounted.current && !navigated) {
                setSubmitting(false);
                submitLockRef.current = false;
            }
        }
    };

    return (
        <div className="min-h-screen bg-slate-50 px-3 py-4 sm:px-4 sm:py-10">
            <div className="max-w-4xl mx-auto">
                <BackButton
                    href={studentRoute(studentId, returnContext)}
                    label="กลับหน้าข้อมูลนักเรียน"
                />

                <div className="relative overflow-hidden rounded-3xl border border-gray-200/80 bg-linear-to-br from-white via-slate-50/70 to-emerald-50/40 p-3 sm:p-8 shadow-[0_18px_40px_-24px_rgba(15,23,42,0.45)] md:p-12">
                    <div className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full bg-emerald-200/35 glow-blob-k138" />
                    <div className="pointer-events-none absolute -bottom-24 -left-16 h-52 w-52 rounded-full bg-cyan-200/25 glow-blob-k162" />
                    {/* Header */}
                    <div className="relative z-10 mb-6 text-center sm:mb-12">
                        <div className="relative inline-block mb-6">
                            <div
                                className={`h-16 w-16 sm:h-24 sm:w-24 ${config.bg} rounded-3xl rotate-3 flex items-center justify-center text-white text-4xl shadow-xl relative z-10 transition-transform hover:rotate-6 hover:scale-110`}
                            >
                                <ClipboardCheck className="h-9 w-9 sm:h-12 sm:w-12" aria-hidden="true" />
                            </div>
                        </div>
                        <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">
                            แบบประเมินจากใบงาน
                        </h1>
                        <div className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white/90 px-4 py-2 shadow-sm">
                            <span className="font-bold text-gray-700">
                                {activityTitle}
                            </span>
                            <span className={config.separatorColor}>•</span>
                            <span className={`font-medium ${config.textColor}`}>
                                {studentName}
                            </span>
                        </div>
                    </div>

                    {/* Part 1: Problem Assessment */}
                    <div className={`${assessmentColors.bgLight} mb-8 rounded-3xl border border-gray-200/60 p-8 shadow-sm md:p-10`}>
                        <h2
                            className={`text-2xl font-bold ${assessmentColors.textDark} text-center mb-8 flex flex-col gap-2`}
                        >
                            <span>จากใบงานทั้ง 2 ใบ</span>
                            <span className="opacity-80 text-lg">
                                คุณครูคิดว่าเด็กคนนี้มีปัญหาอะไรบ้าง
                            </span>
                        </h2>

                        <div className="grid md:grid-cols-2 gap-4 md:gap-8">
                            {/* Internal Problems */}
                            <div>
                                <div className="mb-4 bg-white p-4 rounded-xl border-2 border-gray-100">
                                    <div className="flex items-center gap-2 mb-2">
                                        <div
                                            className={`w-3 h-3 rounded-full ${assessmentColors.button}`}
                                            aria-hidden="true"
                                        />
                                        <span
                                            className={`${assessmentColors.textDark} font-bold text-lg`}
                                        >
                                            ปัญหาภายใน
                                        </span>
                                    </div>
                                    <p
                                        className={`${assessmentColors.text} text-sm leading-relaxed`}
                                    >
                                        ปัญหาที่เกิดจากความคิด ความรู้สึก
                                        และโลกภายในจิตใจ เช่น ขาดความมั่นใจ,
                                        รู้สึกไร้ค่า
                                    </p>
                                </div>
                                <textarea
                                    readOnly={submitting}
                                    value={internalProblems}
                                    maxLength={
                                        INPUT_LIMITS.activity.internalProblems
                                    }
                                    onChange={(e) =>
                                        setInternalProblems(e.target.value)
                                    }
                                    aria-label="ปัญหาภายใน"
                                    placeholder="ระบุปัญหาภายในที่พบ..."
                                    className={`w-full min-h-32 p-3 sm:h-40 sm:p-5 border-2 ${assessmentColors.border} bg-white rounded-2xl ${assessmentColors.borderFocus} focus:ring-4 ${assessmentColors.ringFocus} focus:ring-opacity-20 focus:outline-none resize-none transition-base shadow-sm`}
                                />
                            </div>

                            {/* External Problems */}
                            <div>
                                <div className="mb-4 bg-white p-4 rounded-xl border-2 border-gray-100">
                                    <div className="flex items-center gap-2 mb-2">
                                        <div
                                            className={`w-3 h-3 rounded-full ${assessmentColors.button}`}
                                            aria-hidden="true"
                                        />
                                        <span
                                            className={`${assessmentColors.textDark} font-bold text-lg`}
                                        >
                                            ปัญหาภายนอก
                                        </span>
                                    </div>
                                    <p
                                        className={`${assessmentColors.text} text-sm leading-relaxed`}
                                    >
                                        ปัญหาจากสภาพแวดล้อมและปัจจัยรอบตัว เช่น
                                        การถูกกลั่นแกล้ง, ปัญหาครอบครัว
                                    </p>
                                </div>
                                <textarea
                                    readOnly={submitting}
                                    value={externalProblems}
                                    maxLength={
                                        INPUT_LIMITS.activity.externalProblems
                                    }
                                    onChange={(e) =>
                                        setExternalProblems(e.target.value)
                                    }
                                    aria-label="ปัญหาภายนอก"
                                    placeholder="ระบุปัญหาภายนอกที่พบ..."
                                    className={`w-full min-h-32 p-3 sm:h-40 sm:p-5 border-2 ${assessmentColors.border} bg-white rounded-2xl ${assessmentColors.borderFocus} focus:ring-4 ${assessmentColors.ringFocus} focus:ring-opacity-20 focus:outline-none resize-none transition-base shadow-sm`}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Part 2: Problem Type Selection */}
                    <div className="mb-10 rounded-3xl border border-gray-200/80 bg-white/85 p-4 sm:p-8 text-center shadow-sm md:p-10">
                        <h2 className="text-xl md:text-2xl font-bold text-gray-800 mb-8 leading-relaxed">
                            จากการดูใบงานแล้ว คุณครูคิดว่าเด็กคนนี้
                            <br className="hidden md:block" />
                            มี{" "}
                            <span className="text-cyan-600 underline decoration-wavy underline-offset-4">
                                ปัญหาหลัก
                            </span>{" "}
                            เป็นด้านใดมากกว่ากัน?
                        </h2>

                        <div className="flex flex-col sm:flex-row gap-3 sm:gap-6 justify-center max-w-2xl mx-auto">
                            <button
                                type="button"
                                disabled={submitting}
                                onClick={() => setProblemType("internal")}
                                aria-pressed={problemType === "internal"}
                                className={`flex-1 px-4 py-3 sm:px-8 sm:py-6 rounded-2xl font-bold text-lg transition-base transform hover:-translate-y-1 duration-300 relative group overflow-hidden ${
                                    problemType === "internal"
                                        ? `${assessmentColors.button} text-white shadow-xl scale-105 ring-4 ring-offset-2 ring-transparent`
                                        : "bg-white text-gray-600 hover:bg-gray-50 shadow-md hover:shadow-lg border border-gray-100"
                                }`}
                            >
                                <div className="relative z-10 flex flex-col items-center gap-2">
                                    {problemType === "internal" && <Check className="absolute right-0 top-0 h-5 w-5" aria-hidden="true" />}
                                    <Brain className="w-8 h-8" aria-hidden="true" />
                                    <span>ปัญหาภายใน</span>
                                </div>
                            </button>

                            <button
                                type="button"
                                disabled={submitting}
                                onClick={() => setProblemType("external")}
                                aria-pressed={problemType === "external"}
                                className={`flex-1 px-4 py-3 sm:px-8 sm:py-6 rounded-2xl font-bold text-lg transition-base transform hover:-translate-y-1 duration-300 relative group overflow-hidden ${
                                    problemType === "external"
                                        ? `${assessmentColors.button} text-white shadow-xl scale-105 ring-4 ring-offset-2 ring-transparent`
                                        : "bg-white text-gray-600 hover:bg-gray-50 shadow-md hover:shadow-lg border border-gray-100"
                                }`}
                            >
                                <div className="relative z-10 flex flex-col items-center gap-2">
                                    {problemType === "external" && <Check className="absolute right-0 top-0 h-5 w-5" aria-hidden="true" />}
                                    <Globe className="w-8 h-8" aria-hidden="true" />
                                    <span>ปัญหาภายนอก</span>
                                </div>
                            </button>
                        </div>
                    </div>

                    {/* Submit Button */}
                    <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={!canSubmit || submitting}
                        className={`w-full py-5 rounded-2xl font-bold text-xl transition-base flex items-center justify-center gap-3 hover:-translate-y-1 active:scale-[0.98] ${
                            canSubmit
                                ? `${assessmentColors.button} text-white shadow-sm ${assessmentColors.buttonHover}`
                                : "bg-gray-100 text-gray-400 cursor-not-allowed shadow-none border border-gray-200"
                        }`}
                    >
                        {submitting ? (
                            <>
                                <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
                                กำลังบันทึกข้อมูล…
                            </>
                        ) : (
                            <>
                                <span>บันทึกผลการประเมิน</span>
                                <ArrowRight className="w-6 h-6" aria-hidden="true" />
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
}
