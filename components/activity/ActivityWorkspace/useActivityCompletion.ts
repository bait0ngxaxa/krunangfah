import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { confirmActivityComplete } from "@/lib/actions/activity";
import {
    studentHelpAssessmentRoute,
    studentHelpEncouragementRoute,
} from "@/lib/constants/student-routes";
import type { ActivityProgressData, ActivityWorkspaceProps } from "./types";
import type { TeacherNotesDraft } from "./useTeacherNotesDraft";

interface ActivityCompletionOptions
    extends Pick<ActivityWorkspaceProps, "studentId" | "phqResultId" | "returnContext"> {
    currentProgress: ActivityProgressData | undefined;
    notes: TeacherNotesDraft;
    /** Shared with worksheet uploads and deletes, which must not overlap completion. */
    worksheetLockRef: RefObject<boolean>;
}

export interface ActivityCompletion {
    /** The draft, with edits and saves refused while completion is running. */
    notes: TeacherNotesDraft;
    isConfirming: boolean;
    isDecisionOpen: boolean;
    conflictNoticeRef: RefObject<HTMLDivElement | null>;
    requestComplete: () => Promise<void>;
    saveAndComplete: () => Promise<void>;
    discardAndComplete: () => Promise<void>;
    returnToEdit: () => void;
}

/**
 * Completing an activity leaves the page and drops any notes draft, so unsaved
 * text needs a decision first. Notes and completion are separate server
 * actions: saved notes stay saved when completion then fails.
 */
export function useActivityCompletion({
    studentId,
    phqResultId,
    returnContext,
    currentProgress,
    notes,
    worksheetLockRef,
}: ActivityCompletionOptions): ActivityCompletion {
    const router = useRouter();
    const mounted = useRef(false);
    const completing = useRef(false);
    const conflictNoticeRef = useRef<HTMLDivElement>(null);
    const currentId = useRef(currentProgress?.id);
    const [isConfirming, setIsConfirming] = useState(false);
    const [decisionFor, setDecisionFor] = useState<string | null>(null);
    const [conflictFocusCount, setConflictFocusCount] = useState(0);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    useLayoutEffect(() => {
        currentId.current = currentProgress?.id;
    }, [currentProgress?.id]);
    useEffect(() => {
        // Runs after the notice has rendered, including one a save just raised.
        if (conflictFocusCount > 0) conflictNoticeRef.current?.focus();
    }, [conflictFocusCount]);

    const showConflict = (): void => setConflictFocusCount((count) => count + 1);

    const saveDraft = async (progressId: string): Promise<boolean> => {
        const { status } = await notes.save();
        if (!mounted.current) return false;
        if (status === "conflict") showConflict();
        if (status !== "saved") return false;
        if (currentId.current === progressId) return true;
        toast.error("กิจกรรมนี้เปลี่ยนไปแล้ว กรุณาตรวจสอบก่อนยืนยันอีกครั้ง");
        return false;
    };

    /** True once navigation has started. */
    const confirmAndNavigate = async (progressId: string): Promise<boolean> => {
        const result = await confirmActivityComplete(progressId);
        if (!mounted.current) return false;
        if (!result.success || !result.activityNumber) {
            toast.error(result.error || "เกิดข้อผิดพลาด");
            if (result.refreshRequired) router.refresh();
            return false;
        }
        router.push(
            result.activityNumber === 1
                ? studentHelpAssessmentRoute(
                      studentId,
                      result.activityNumber,
                      phqResultId,
                      returnContext,
                  )
                : studentHelpEncouragementRoute(
                      studentId,
                      result.activityNumber,
                      { phqResultId },
                      returnContext,
                  ),
        );
        return true;
    };

    const isBlocked = (): boolean => worksheetLockRef.current || notes.isSaveInFlight();

    const complete = async (saveFirst: boolean): Promise<void> => {
        setDecisionFor(null);
        if (!currentProgress || isBlocked()) return;
        const progressId = currentProgress.id;
        worksheetLockRef.current = true;
        completing.current = true;
        setIsConfirming(true);
        let navigated = false;
        try {
            const ready = !saveFirst || (await saveDraft(progressId));
            navigated = ready && (await confirmAndNavigate(progressId));
        } catch {
            if (mounted.current) toast.error("เกิดข้อผิดพลาด");
        } finally {
            if (!navigated) {
                worksheetLockRef.current = false;
                completing.current = false;
                setIsConfirming(false);
            }
        }
    };

    const requestComplete = async (): Promise<void> => {
        if (!currentProgress || isBlocked()) return;
        if (notes.conflict) {
            showConflict();
        } else if (notes.isDirty) {
            setDecisionFor(currentProgress.id);
        } else {
            await complete(false);
        }
    };

    return {
        notes: {
            ...notes,
            change: (value) => {
                if (!completing.current) notes.change(value);
            },
            discard: () => {
                if (!completing.current) notes.discard();
            },
            save: async () =>
                completing.current ? { status: "busy" } : notes.save(),
        },
        isConfirming,
        isDecisionOpen: decisionFor !== null && decisionFor === currentProgress?.id,
        conflictNoticeRef,
        requestComplete,
        saveAndComplete: () => complete(true),
        // The draft is left in place: if completion fails, it is still there.
        discardAndComplete: () => complete(false),
        returnToEdit: () => setDecisionFor(null),
    };
}
