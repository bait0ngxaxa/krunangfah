import { useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { updateTeacherNotes } from "@/lib/actions/activity";
import type { ActivityProgressData } from "./types";

interface SavedNotes {
    teacherNotes: string | null;
}

interface DraftState {
    progressId: string;
    value: string;
    /** Saved notes this draft started from. Refreshed props never change it. */
    baseline: string | null;
    conflict: SavedNotes | null;
}

/**
 * Only "saved" proves the draft is stored. "unconfirmed" means the response was
 * lost, so the write may or may not have reached the database.
 */
export interface SaveNotesOutcome {
    status: "saved" | "conflict" | "rejected" | "unconfirmed" | "busy";
}

export interface TeacherNotesDraft {
    value: string;
    isDirty: boolean;
    isSaving: boolean;
    conflict: SavedNotes | null;
    change: (value: string) => void;
    discard: () => void;
    keepDraft: () => void;
    acceptLatest: () => void;
    save: () => Promise<SaveNotesOutcome>;
    /** Reads the lock itself, so it is correct before the next render. */
    isSaveInFlight: () => boolean;
}

/**
 * A save belongs to the activity and workspace it started in. If either changes,
 * the save gives up its lock at once and its late response changes nothing here.
 * The draft stays, and the server still rejects outdated text.
 */
export function useTeacherNotesDraft(
    progress: Pick<ActivityProgressData, "id" | "teacherNotes"> | undefined,
    workspaceKey: string,
): TeacherNotesDraft {
    const router = useRouter();
    const activeSave = useRef<symbol | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [stored, setStored] = useState<DraftState | null>(null);
    // Cleanup runs when the activity or workspace changes, and on unmount.
    useLayoutEffect(() => () => {
        if (!activeSave.current) return;
        activeSave.current = null;
        setIsSaving(false);
    }, [workspaceKey, progress?.id]);

    const savedNotes = progress?.teacherNotes ?? null;
    const draft = stored && stored.progressId === progress?.id ? stored : null;
    const value = draft?.value ?? savedNotes ?? "";
    const conflict = draft?.conflict ?? null;

    const replaceBaseline = (latest: SavedNotes, nextValue: string): void => {
        if (!progress) return;
        setStored({
            progressId: progress.id,
            value: nextValue,
            baseline: latest.teacherNotes,
            conflict: null,
        });
    };

    const save = async (): Promise<SaveNotesOutcome> => {
        if (activeSave.current) return { status: "busy" };
        if (!progress) return { status: "rejected" };
        if (conflict) return { status: "conflict" };
        const operation = Symbol("teacher notes save");
        activeSave.current = operation;
        setIsSaving(true);
        const progressId = progress.id;
        const baseline = draft ? draft.baseline : savedNotes;
        const isActive = (): boolean => activeSave.current === operation;
        try {
            const result = await updateTeacherNotes(progressId, value, baseline);
            // A retry after a lost response finds this exact text already saved.
            const alreadySaved =
                !result.success &&
                result.code === "STALE_DATA" &&
                result.latest.teacherNotes === value;
            if (result.success || alreadySaved) {
                if (isActive()) {
                    setStored({ progressId, value, baseline: value, conflict: null });
                    toast.success("บันทึกโน๊ตสำเร็จ");
                    router.refresh();
                }
                return { status: "saved" };
            }
            if (result.code === "STALE_DATA") {
                if (isActive()) {
                    setStored({ progressId, value, baseline, conflict: result.latest });
                }
                return { status: "conflict" };
            }
            if (isActive()) {
                toast.error(result.error || "เกิดข้อผิดพลาดในการบันทึก");
                if (result.refreshRequired) router.refresh();
            }
            return { status: "rejected" };
        } catch {
            if (isActive()) toast.error("เกิดข้อผิดพลาดในการบันทึก");
            return { status: "unconfirmed" };
        } finally {
            if (isActive()) {
                activeSave.current = null;
                setIsSaving(false);
            }
        }
    };

    return {
        value,
        // Text that matches the saved notes needs no saving, even if the save that
        // stored it finished after the teacher had left that workspace.
        isDirty:
            draft !== null &&
            draft.value !== (draft.baseline ?? "") &&
            draft.value !== savedNotes,
        isSaving,
        conflict,
        change: (next) => {
            if (!progress) return;
            setStored({
                progressId: progress.id,
                value: next,
                baseline: draft ? draft.baseline : savedNotes,
                conflict,
            });
        },
        discard: () => setStored(null),
        keepDraft: () => {
            if (conflict) replaceBaseline(conflict, value);
        },
        acceptLatest: () => {
            if (!conflict) return;
            replaceBaseline(conflict, conflict.teacherNotes ?? "");
            router.refresh();
        },
        save,
        isSaveInFlight: () => activeSave.current !== null,
    };
}
