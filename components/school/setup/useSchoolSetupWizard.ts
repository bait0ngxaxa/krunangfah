"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { createSchoolAndLink } from "@/lib/actions/school-setup.actions";
import {
    completeOnboarding,
    saveOnboardingProgress,
} from "@/lib/actions/onboarding.actions";
import {
    getOnboardingStatusForStep,
} from "@/lib/onboarding/school-setup-resume";
import type {
    SchoolClassItem,
    TeacherRosterItem,
} from "@/types/school-setup.types";
import { schoolInfoSchema, type SchoolInfoData } from "./constants";
import type { StepIndex, UseSchoolSetupWizardReturn } from "./types";

const SETUP_REQUEST_ERROR = "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง";

interface UseSchoolSetupWizardParams {
    initialStep: StepIndex;
    initialClasses: SchoolClassItem[];
    initialRoster: TeacherRosterItem[];
    initialSchoolInfo: { name: string; province?: string } | null;
}

export function useSchoolSetupWizard({
    initialStep,
    initialClasses,
    initialRoster,
    initialSchoolInfo,
}: UseSchoolSetupWizardParams): UseSchoolSetupWizardReturn {
    const [step, setStep] = useState<StepIndex>(initialStep);
    const [classes, setClasses] = useState<SchoolClassItem[]>(initialClasses);
    const [roster, setRoster] = useState<TeacherRosterItem[]>(initialRoster);
    const [schoolInfo, setSchoolInfo] = useState(initialSchoolInfo);
    const [serverError, setServerError] = useState<string | null>(null);
    const [pendingDestination, setPendingDestination] = useState<StepIndex | "finish" | null>(null);
    const isProgressPending = pendingDestination !== null;

    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<SchoolInfoData>({
        resolver: zodResolver(schoolInfoSchema),
    });

    async function onSchoolInfoSubmit(data: SchoolInfoData): Promise<void> {
        setServerError(null);

        try {
            const result = await createSchoolAndLink(data);
            if (!result.success) {
                setServerError(result.message);
                return;
            }
            setSchoolInfo({ name: data.name, province: data.province });
            setStep(1);
        } catch {
            setServerError(SETUP_REQUEST_ERROR);
        }
    }

    async function goToStep(nextStep: StepIndex): Promise<void> {
        if (nextStep === step || isProgressPending) return;

        const nextStatus = getOnboardingStatusForStep(nextStep);
        if (!nextStatus) {
            setStep(nextStep);
            return;
        }

        setPendingDestination(nextStep);
        setServerError(null);

        try {
            const result = await saveOnboardingProgress({
                status: nextStatus,
            });

            if (!result.success) {
                setServerError(result.message);
                return;
            }

            setStep(nextStep);
        } catch {
            setServerError(SETUP_REQUEST_ERROR);
        } finally {
            setPendingDestination(null);
        }
    }

    async function handleFinish(): Promise<void> {
        if (!schoolInfo?.name) {
            setStep(0);
            setServerError("กรุณากรอกข้อมูลโรงเรียนให้ครบก่อนเสร็จสิ้น");
            return;
        }

        if (isProgressPending) return;

        setPendingDestination("finish");
        setServerError(null);

        try {
            const result = await completeOnboarding();
            if (!result.success) {
                setServerError(result.message);
                return;
            }

            window.location.href = "/dashboard";
        } catch {
            setServerError(SETUP_REQUEST_ERROR);
        } finally {
            setPendingDestination(null);
        }
    }

    return {
        step,
        classes,
        roster,
        schoolInfo,
        serverError,
        isSubmitting,
        isProgressPending,
        isBackPending: typeof pendingDestination === "number" && pendingDestination < step,
        register,
        errors,
        goToStep,
        setClasses,
        setRoster,
        onSchoolInfoSubmit,
        handleFinish,
        handleSubmitForm: handleSubmit(onSchoolInfoSubmit),
    };
}
