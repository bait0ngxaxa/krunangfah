"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Calendar, PartyPopper } from "lucide-react";
import {
    getWorkspaceColorConfig,
    getActivityName,
    getWorksheetActivityIndices,
} from "./ActivityWorkspace/constants";

interface ActivityCompletionPageProps {
    studentId: string;
    studentName: string;
    riskLevel: "orange" | "yellow" | "green";
    activityNumber: number;
    assessmentPeriodLabel?: string;
}

export function ActivityCompletionPage({
    studentId: _studentId,
    studentName,
    riskLevel,
    activityNumber,
    assessmentPeriodLabel,
}: ActivityCompletionPageProps) {
    const router = useRouter();
    const [thankYouVisible, setThankYouVisible] = useState(false);
    const [scheduleVisible, setScheduleVisible] = useState(false);
    const [finalButtonVisible, setFinalButtonVisible] = useState(false);

    const config = getWorkspaceColorConfig(riskLevel);
    const completionButtonClass =
        riskLevel === "orange"
            ? "bg-orange-500 hover:bg-orange-600"
            : riskLevel === "yellow"
              ? "bg-yellow-400 hover:bg-yellow-500"
              : "bg-green-500 hover:bg-green-600";
    const currentActivityName = getActivityName(activityNumber);

    // Find actual next activity from ACTIVITY_INDICES (not just +1)
    const activityIndices = getWorksheetActivityIndices(riskLevel);
    const currentIndex = activityIndices.indexOf(activityNumber);
    const hasNextActivity =
        currentIndex >= 0 && currentIndex < activityIndices.length - 1;
    const nextActivityNumber = hasNextActivity
        ? activityIndices[currentIndex + 1]
        : undefined;
    const nextActivityName = nextActivityNumber
        ? getActivityName(nextActivityNumber)
        : undefined;

    // Animate elements
    useEffect(() => {
        const prefersReducedMotion = window.matchMedia(
            "(prefers-reduced-motion: reduce)",
        ).matches;
        if (prefersReducedMotion) {
            const timer = window.setTimeout(() => {
                setThankYouVisible(true);
                setScheduleVisible(true);
                setFinalButtonVisible(true);
            }, 0);
            return () => window.clearTimeout(timer);
        }

        const thankYouTimer = window.setTimeout(
            () => setThankYouVisible(true),
            500,
        );
        const scheduleTimer = window.setTimeout(
            () => setScheduleVisible(true),
            1500,
        );
        const finalButtonTimer = window.setTimeout(
            () => setFinalButtonVisible(true),
            2500,
        );

        return () => {
            window.clearTimeout(thankYouTimer);
            window.clearTimeout(scheduleTimer);
            window.clearTimeout(finalButtonTimer);
        };
    }, []);

    const handleBackToDashboard = () => {
        router.push("/dashboard");
    };

    return (
        <div
            className={`min-h-screen ${config.bgLight} flex items-center justify-center px-3 py-6 sm:px-4 sm:py-12`}
        >
            <div className="max-w-2xl mx-auto text-center relative pointer-events-none">
                {/* Thank You Section */}
                <div
                    className={`transition-base duration-1000 motion-reduce:transition-none ease-out pointer-events-auto ${
                        thankYouVisible
                            ? "opacity-100 translate-y-0 scale-100"
                            : "opacity-0 translate-y-8 scale-95"
                    }`}
                >
                    <div className="relative inline-block mb-4 sm:mb-8 group">
                        <div
                            className={`h-24 w-24 sm:h-32 sm:w-32 ${config.bg} rounded-3xl rotate-6 flex items-center justify-center text-white mx-auto shadow-sm relative z-10 group-hover:rotate-12 group-hover:scale-110 transition-transform duration-500`}
                        >
                            <PartyPopper
                                className="w-16 h-16 motion-safe:animate-bounce-slow"
                                aria-hidden="true"
                            />
                        </div>
                    </div>

                    <div className="bg-white rounded-3xl p-4 sm:p-8 border-2 border-gray-100 shadow-sm mb-8">
                        <h1 className="text-4xl md:text-5xl font-bold text-gray-800 mb-4 tracking-tight">
                            ขอบคุณที่ชวนเด็กทำ
                        </h1>
                        <p
                            className={`text-2xl md:text-3xl font-bold ${config.textColor}`}
                        >
                            กิจกรรมที่ {activityNumber}: {currentActivityName}
                        </p>
                    </div>
                </div>

                {/* Schedule Section - Only show if there's a next activity */}
                {hasNextActivity && nextActivityName && (
                    <div
                        className={`mt-8 bg-white rounded-3xl p-4 sm:p-8 shadow-sm border-2 border-gray-100 pointer-events-auto hover:shadow-md transition-base duration-1000 motion-reduce:transition-none ${
                            scheduleVisible
                                ? "opacity-100 translate-y-0"
                                : "opacity-0 translate-y-8"
                        }`}
                    >
                        <div className="flex items-center justify-center gap-3 mb-6">
                            <div className={`w-12 h-12 rounded-2xl bg-white border ${config.borderColor} shadow-sm flex items-center justify-center ${config.textColor} rotate-3`}>
                                <Calendar className="w-6 h-6" aria-hidden="true" />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <p className="text-xl text-gray-600">
                                อีก{" "}
                                <span className={`font-bold text-2xl ${config.textColor}`}>
                                    1 สัปดาห์
                                </span>
                            </p>
                            <p className="text-xl text-gray-800">
                                มาชวนเด็กทำ
                                <span
                                    className={`block mt-2 text-2xl font-bold ${config.textColor}`}
                                >
                                    กิจกรรมที่ {nextActivityNumber}:{" "}
                                    {nextActivityName}
                                </span>
                                กันนะ
                            </p>
                        </div>
                    </div>
                )}

                {/* All activities completed message */}
                {!hasNextActivity && (
                    <div
                        className={`mt-8 bg-white rounded-3xl p-4 sm:p-8 shadow-sm border-2 border-gray-100 pointer-events-auto transition-base duration-1000 motion-reduce:transition-none ${
                            scheduleVisible
                                ? "opacity-100 translate-y-0"
                                : "opacity-0 translate-y-8"
                        }`}
                    >
                        <div className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full ${config.bgLight} motion-safe:animate-bounce`}>
                            <PartyPopper
                                className={`h-8 w-8 ${config.textColor}`}
                                aria-hidden="true"
                            />
                        </div>
                        <p className="text-2xl text-gray-800 mb-2 font-bold">
                            <span className={config.textColor}>ยินดีด้วย!</span>
                        </p>
                        <p className="text-xl text-gray-600">
                            ทำกิจกรรมครบทุกกิจกรรมแล้ว
                            {assessmentPeriodLabel && (
                                <span className={`mt-2 block text-base font-medium ${config.textColor}`}>
                                    ({assessmentPeriodLabel})
                                </span>
                            )}
                        </p>
                    </div>
                )}

                {/* Back to Dashboard Button */}
                <button
                    type="button"
                    onClick={handleBackToDashboard}
                    disabled={!finalButtonVisible}
                    className={`pointer-events-auto mt-12 inline-flex items-center gap-3 px-10 py-5 text-white rounded-full font-bold text-xl shadow-sm hover:shadow-md hover:-translate-y-1 hover:scale-105 transition-base duration-500 group relative overflow-hidden ${completionButtonClass} ${
                        finalButtonVisible
                            ? "opacity-100 translate-y-0"
                            : "opacity-0 translate-y-8"
                    }`}
                >
                    <span className="relative">กลับหน้าหลัก</span>
                    <ArrowRight
                        className="w-6 h-6 relative group-hover:translate-x-1 transition-transform"
                        aria-hidden="true"
                    />
                </button>

                {/* Student name */}
                <p
                    className={`mt-8 text-gray-500 font-medium transition-base duration-1000 motion-reduce:transition-none ${
                        finalButtonVisible ? "opacity-100" : "opacity-0"
                    }`}
                >
                    สำหรับ:{" "}
                    <span className="text-gray-800 font-bold">
                        {studentName}
                    </span>
                </p>
            </div>
        </div>
    );
}
