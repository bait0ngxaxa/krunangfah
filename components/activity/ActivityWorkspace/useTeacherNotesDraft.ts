import { useEffect, useRef, useState } from "react";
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

export interface TeacherNotesDraft {
    value: string;
    isDirty: boolean;
    isSaving: boolean;
    conflict: SavedNotes | null;
    change: (value: string) => void;
    discard: () => void;
    keepDraft: () => void;
    acceptLatest: () => void;
    save: () => Promise<void>;
}

export function useTeacherNotesDraft(
    progress: Pick<ActivityProgressData, "id" | "teacherNotes"> | undefined,
): TeacherNotesDraft {
    const router = useRouter();
    const saveLock = useRef(false);
    const mounted = useRef(false);
    const [isSaving, setIsSaving] = useState(false);
    const [stored, setStored] = useState<DraftState | null>(null);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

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

    const save = async (): Promise<void> => {
        if (!progress || conflict || saveLock.current) return;
        saveLock.current = true;
        setIsSaving(true);
        const progressId = progress.id;
        const baseline = draft ? draft.baseline : savedNotes;
        try {
            const result = await updateTeacherNotes(progressId, value, baseline);
            if (!mounted.current) return;

            // A retry after a lost response finds this exact text already saved.
            const alreadySaved =
                !result.success &&
                result.code === "STALE_DATA" &&
                result.latest.teacherNotes === value;
            if (result.success || alreadySaved) {
                setStored({ progressId, value, baseline: value, conflict: null });
                toast.success("บันทึกโน๊ตสำเร็จ");
                router.refresh();
            } else if (result.code === "STALE_DATA") {
                setStored({ progressId, value, baseline, conflict: result.latest });
            } else {
                toast.error(result.error || "เกิดข้อผิดพลาดในการบันทึก");
            }
        } catch {
            if (mounted.current) toast.error("เกิดข้อผิดพลาดในการบันทึก");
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
    };
}
