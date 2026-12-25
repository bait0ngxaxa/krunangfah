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
    /**
     * Saved notes this draft started from, or the newest ones the server has
     * confirmed since. Refreshed props never change it.
     */
    baseline: string | null;
    conflict: SavedNotes | null;
    /**
     * Notes known to be older than the server's last answer. Props can still
     * show them until a refresh arrives, so they prove nothing about the draft.
     */
    outdated: ReadonlySet<string | null>;
    /**
     * This exact text was submitted and the page never learned the result. Only
     * then may refreshed props that show the text count as proof it was saved.
     */
    outcomeUnknown: boolean;
}

/** Moves a draft on after props: finished drafts go, and caught-up props are trusted again. */
function reconcile(
    draft: DraftState,
    progressId: string | undefined,
    propsNotes: string | null,
): DraftState | null {
    if (draft.progressId !== progressId) {
        // Unsaved text waits for its activity. What was saved then may since have changed.
        const isUnsaved = draft.conflict !== null || draft.value !== (draft.baseline ?? "");
        return isUnsaved ? draft : null;
    }
    if (draft.outdated.has(propsNotes)) return draft;
    if (draft.outcomeUnknown && draft.value === propsNotes) return null;
    return draft.outdated.size > 0 ? { ...draft, outdated: new Set() } : draft;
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
    /** Latest saved notes known here, which can be newer than the page's props. */
    savedNotes: string | null;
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
        setStored((latest) =>
            latest?.progressId === progress?.id && latest
                ? { ...latest, outcomeUnknown: true }
                : latest,
        );
    }, [workspaceKey, progress?.id]);

    const propsNotes = progress?.teacherNotes ?? null;
    const reconciled = stored && reconcile(stored, progress?.id, propsNotes);
    if (reconciled !== stored) setStored(reconciled);
    const draft = reconciled?.progressId === progress?.id ? reconciled : null;
    const conflict = draft?.conflict ?? null;
    const savedNotes = draft?.outdated.has(propsNotes)
        ? (conflict ? conflict.teacherNotes : draft.baseline)
        : propsNotes;
    const value = draft?.value ?? savedNotes ?? "";

    /** Starts again from notes the server has confirmed, keeping older ones outdated. */
    const adopt = (saved: string | null, nextValue: string): void => {
        if (!draft) return;
        const { progressId, outdated } = draft;
        setStored({
            progressId, value: nextValue, baseline: saved,
            conflict: null, outdated, outcomeUnknown: false,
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
        /** The server's answer is newer than everything this page showed before asking. */
        const outdatedBy = (latest: string | null): ReadonlySet<string | null> =>
            new Set([...(draft?.outdated ?? []), baseline, propsNotes]
                .filter((notes) => notes !== latest));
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
                    setStored({
                        progressId, value, baseline: value,
                        conflict: null, outdated: outdatedBy(value), outcomeUnknown: false,
                    });
                    toast.success("บันทึกโน๊ตสำเร็จ");
                    router.refresh();
                }
                return { status: "saved" };
            }
            if (result.code === "STALE_DATA") {
                if (isActive()) {
                    const { latest } = result;
                    setStored({
                        progressId, value, baseline, conflict: latest,
                        outdated: outdatedBy(latest.teacherNotes), outcomeUnknown: false,
                    });
                }
                return { status: "conflict" };
            }
            if (isActive()) {
                toast.error(result.error || "เกิดข้อผิดพลาดในการบันทึก");
                if (result.refreshRequired) router.refresh();
            }
            return { status: "rejected" };
        } catch {
            if (isActive()) {
                setStored((latest) => latest && { ...latest, outcomeUnknown: true });
                toast.error("เกิดข้อผิดพลาดในการบันทึก");
            }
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
        savedNotes,
        // Never compare with props here: unsaved text can equal notes they still
        // show from before the last save.
        isDirty: draft !== null && draft.value !== (draft.baseline ?? ""),
        isSaving,
        conflict,
        change: (next) => {
            if (!progress) return;
            setStored({
                progressId: progress.id,
                value: next,
                baseline: draft ? draft.baseline : savedNotes,
                conflict,
                outdated: draft?.outdated ?? new Set(),
                outcomeUnknown: false,
            });
        },
        discard: () => {
            if (draft?.outdated.has(propsNotes)) adopt(savedNotes, savedNotes ?? "");
            else setStored(null);
        },
        keepDraft: () => {
            if (conflict) adopt(conflict.teacherNotes, value);
        },
        acceptLatest: () => {
            if (!conflict) return;
            adopt(conflict.teacherNotes, conflict.teacherNotes ?? "");
            router.refresh();
        },
        save,
        isSaveInFlight: () => activeSave.current !== null,
    };
}
