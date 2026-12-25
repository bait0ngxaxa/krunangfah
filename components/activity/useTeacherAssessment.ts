import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { submitTeacherAssessment } from "@/lib/actions/activity";
import type {
    SavedAssessment,
    SubmitAssessmentData,
} from "@/lib/actions/activity/types";
import {
    studentHelpEncouragementRoute,
    type CareReturnContext,
} from "@/lib/constants/student-routes";

interface UseTeacherAssessmentOptions {
    studentId: string;
    activityProgressId: string;
    activityNumber: number;
    savedAssessment: SavedAssessment;
    phqResultId?: string;
    returnContext?: CareReturnContext;
}

interface TeacherAssessmentState {
    internalProblems: string;
    setInternalProblems: (value: string) => void;
    externalProblems: string;
    setExternalProblems: (value: string) => void;
    problemType: SavedAssessment["problemType"];
    setProblemType: (value: "internal" | "external") => void;
    submitting: boolean;
    canSubmit: boolean;
    conflict: SavedAssessment | null;
    keepDraft: () => void;
    acceptLatest: () => void;
    handleSubmit: () => Promise<void>;
}

function isSameAssessment(
    saved: SavedAssessment,
    submitted: SubmitAssessmentData,
): boolean {
    return (
        saved.internalProblems === submitted.internalProblems &&
        saved.externalProblems === submitted.externalProblems &&
        saved.problemType === submitted.problemType
    );
}

export function useTeacherAssessment({
    studentId,
    activityProgressId,
    activityNumber,
    savedAssessment,
    phqResultId,
    returnContext,
}: UseTeacherAssessmentOptions): TeacherAssessmentState {
    const router = useRouter();
    const [internalProblems, setInternalProblems] = useState(
        savedAssessment.internalProblems ?? "",
    );
    const [externalProblems, setExternalProblems] = useState(
        savedAssessment.externalProblems ?? "",
    );
    const [problemType, setProblemType] = useState(savedAssessment.problemType);
    // The version these fields came from. Refreshed props never change it.
    const [editVersion, setEditVersion] = useState(savedAssessment.updatedAt);
    const [conflict, setConflict] = useState<SavedAssessment | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const submitLockRef = useRef(false);
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const isComplete = Boolean(
        internalProblems.trim() && externalProblems.trim() && problemType,
    );

    const handleSubmit = async (): Promise<void> => {
        if (!isComplete || !problemType || conflict || submitLockRef.current) return;

        const submitted = { internalProblems, externalProblems, problemType };
        submitLockRef.current = true;
        setSubmitting(true);
        let navigated = false;
        try {
            const result = await submitTeacherAssessment(
                activityProgressId,
                submitted,
                editVersion,
            );

            if (!mounted.current) return;
            const isStale = !result.success && result.code === "STALE_DATA";
            // A retry after a lost response finds these exact answers already saved.
            if (result.success || (isStale && isSameAssessment(result.latest, submitted))) {
                // Redirect to encouragement page with problem type and activity number
                router.push(
                    studentHelpEncouragementRoute(studentId, activityNumber, {
                        type: submitted.problemType,
                        phqResultId: phqResultId || undefined,
                    }, returnContext),
                );
                // Going back must reload this form with the version just saved.
                router.refresh();
                navigated = true;
            } else if (isStale) {
                setConflict(result.latest);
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

    const keepDraft = (): void => {
        if (!conflict) return;
        setEditVersion(conflict.updatedAt);
        setConflict(null);
    };

    const acceptLatest = (): void => {
        if (!conflict) return;
        setInternalProblems(conflict.internalProblems ?? "");
        setExternalProblems(conflict.externalProblems ?? "");
        setProblemType(conflict.problemType);
        keepDraft();
    };

    return {
        internalProblems, setInternalProblems,
        externalProblems, setExternalProblems,
        problemType, setProblemType,
        submitting,
        canSubmit: isComplete && !conflict,
        conflict,
        keepDraft,
        acceptLatest,
        handleSubmit,
    };
}
