import { useEffect, useLayoutEffect, useRef, useState } from "react";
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

export function useTeacherNotesDraft(
    progress: Pick<ActivityProgressData, "id" | "teacherNotes"> | undefined,
): TeacherNotesDraft {
    const router = useRouter();
    const saveLock = useRef(false);
    const mounted = useRef(false);
    const currentId = useRef(progress?.id);
    const [isSaving, setIsSaving] = useState(false);
    const [stored, setStored] = useState<DraftState | null>(null);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    useLayoutEffect(() => {
        currentId.current = progress?.id;
    }, [progress?.id]);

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
        if (saveLock.current) return { status: "busy" };
        if (!progress) return { status: "rejected" };
        if (conflict) return { status: "conflict" };
        saveLock.current = true;
        setIsSaving(true);
        const progressId = progress.id;
        const baseline = draft ? draft.baseline : savedNotes;
        // A late response must not announce, refresh or replace another activity's work.
        const isOnScreen = (): boolean =>
            mounted.current && currentId.current === progressId;
        const storeOwnDraft = (next: DraftState): void =>
            setStored((latest) =>
                latest === null || latest.progressId === progressId ? next : latest,
            );
        try {
            const result = await updateTeacherNotes(progressId, value, baseline);
            // A retry after a lost response finds this exact text already saved.
            const alreadySaved =
                !result.success &&
                result.code === "STALE_DATA" &&
                result.latest.teacherNotes === value;
            if (result.success || alreadySaved) {
                storeOwnDraft({ progressId, value, baseline: value, conflict: null });
                if (isOnScreen()) {
                    toast.success("บันทึกโน๊ตสำเร็จ");
                    router.refresh();
                }
                return { status: "saved" };
            }
            if (result.code === "STALE_DATA") {
                storeOwnDraft({ progressId, value, baseline, conflict: result.latest });
                return { status: "conflict" };
            }
            if (isOnScreen()) {
                toast.error(result.error || "เกิดข้อผิดพลาดในการบันทึก");
                if (result.refreshRequired) router.refresh();
            }
            return { status: "rejected" };
        } catch {
            if (isOnScreen()) toast.error("เกิดข้อผิดพลาดในการบันทึก");
            return { status: "unconfirmed" };
        } finally {
            saveLock.current = false;
            setIsSaving(false);
        }
    };

    return {
        value,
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
        isSaveInFlight: () => saveLock.current,
    };
}
