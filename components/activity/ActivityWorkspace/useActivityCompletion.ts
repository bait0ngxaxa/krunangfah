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
    workspaceKey: string;
    activityProgress: ActivityProgressData[];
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

/** One uninterrupted visit. Returning to the same key later starts a new visit. */
interface WorkspaceVisit {
    key: string;
}

/** One completion attempt and the workspace it was started from. */
interface CompletionOperation {
    visit: WorkspaceVisit;
    progressId: string;
}

interface WorkspaceSnapshot {
    visit: WorkspaceVisit;
    currentId: string | undefined;
    completedIds: ReadonlySet<string>;
}

/**
 * Completing an activity moves the workspace on to the next one, sometimes
 * before its own response is handled. That is still the same operation, so an
 * activity that is no longer current stays relevant once it shows as completed.
 */
function isOperationRelevant(
    { visit, progressId }: CompletionOperation,
    latest: WorkspaceSnapshot,
): boolean {
    return (
        latest.visit === visit &&
        (latest.currentId === progressId || latest.completedIds.has(progressId))
    );
}

/**
 * Completing an activity leaves the page and drops any notes draft, so unsaved
 * text needs a decision first. Notes and completion are separate server
 * actions: saved notes stay saved when completion then fails.
 *
 * Each attempt owns the shared lock. When the student, screening, return context
 * or activity changes underneath it, the attempt loses the lock at once and its
 * late response may no longer navigate, refresh, notify or unlock anything.
 */
export function useActivityCompletion({
    studentId,
    phqResultId,
    returnContext,
    workspaceKey,
    activityProgress,
    currentProgress,
    notes,
    worksheetLockRef,
}: ActivityCompletionOptions): ActivityCompletion {
    const router = useRouter();
    const mounted = useRef(false);
    const operation = useRef<CompletionOperation | null>(null);
    const conflictNoticeRef = useRef<HTMLDivElement>(null);
    const latest = useRef<WorkspaceSnapshot>({
        visit: { key: workspaceKey },
        currentId: currentProgress?.id,
        completedIds: new Set(),
    });
    const [isConfirming, setIsConfirming] = useState(false);
    const [decisionFor, setDecisionFor] = useState<string | null>(null);
    const [conflictFocusCount, setConflictFocusCount] = useState(0);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    useLayoutEffect(() => {
        const { visit } = latest.current;
        latest.current = {
            visit: visit.key === workspaceKey ? visit : { key: workspaceKey },
            currentId: currentProgress?.id,
            completedIds: new Set(
                activityProgress
                    .filter(({ status }) => status === "completed")
                    .map(({ id }) => id),
            ),
        };
        if (!operation.current || isOperationRelevant(operation.current, latest.current)) return;
        operation.current = null;
        worksheetLockRef.current = false;
        setIsConfirming(false);
    }, [workspaceKey, currentProgress?.id, activityProgress, worksheetLockRef]);
    useEffect(() => {
        // Runs after the notice has rendered, including one a save just raised.
        if (conflictFocusCount > 0) conflictNoticeRef.current?.focus();
    }, [conflictFocusCount]);

    const showConflict = (): void => setConflictFocusCount((count) => count + 1);

    const isActive = (current: CompletionOperation): boolean =>
        mounted.current &&
        operation.current === current &&
        isOperationRelevant(current, latest.current);

    const saveDraft = async (current: CompletionOperation): Promise<boolean> => {
        const { status } = await notes.save();
        // The teacher has left that workspace since, so say nothing here.
        if (!mounted.current || latest.current.visit !== current.visit) return false;
        if (status === "conflict" && isActive(current)) showConflict();
        if (status !== "saved") return false;
        if (isActive(current) && latest.current.currentId === current.progressId) return true;
        toast.error("กิจกรรมนี้เปลี่ยนไปแล้ว กรุณาตรวจสอบก่อนยืนยันอีกครั้ง");
        return false;
    };

    /** True once navigation has started. */
    const confirmAndNavigate = async (current: CompletionOperation): Promise<boolean> => {
        const result = await confirmActivityComplete(current.progressId);
        if (!isActive(current)) return false;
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
        const current: CompletionOperation = {
            visit: latest.current.visit,
            progressId: currentProgress.id,
        };
        worksheetLockRef.current = true;
        operation.current = current;
        setIsConfirming(true);
        let navigated = false;
        try {
            const ready = !saveFirst || (await saveDraft(current));
            navigated = ready && (await confirmAndNavigate(current));
        } catch {
            if (isActive(current)) toast.error("เกิดข้อผิดพลาด");
        } finally {
            // A replaced attempt no longer owns the lock and must leave it alone.
            if (!navigated && operation.current === current) {
                worksheetLockRef.current = false;
                operation.current = null;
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
                if (!operation.current) notes.change(value);
            },
            discard: () => {
                if (!operation.current) notes.discard();
            },
            save: async () =>
                operation.current ? { status: "busy" } : notes.save(),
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
