import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { updateScheduledDate } from "@/lib/actions/activity/mutations";
import type { SavedSchedule } from "@/lib/actions/activity/types";
import {
    toScheduledDateBaseline,
    toScheduledDateInputValue,
} from "@/lib/utils/scheduled-date";

const SAVE_ERROR = "เกิดข้อผิดพลาดในการบันทึกวันนัดหมาย";

interface ScheduleDraft {
    value: string;
    /** Saved time when editing began. Refreshed props never change it. */
    baseline: string | null;
    conflict: SavedSchedule | null;
}

export interface ScheduledDateEditor {
    /** Latest saved time known here, which can be newer than the page's props. */
    savedDate: string | null;
    isEditing: boolean;
    value: string;
    isSaving: boolean;
    canSave: boolean;
    conflict: SavedSchedule | null;
    error: string | null;
    open: () => void;
    change: (value: string) => void;
    cancel: () => void;
    save: () => Promise<void>;
    keepDraft: () => void;
    acceptLatest: () => void;
}

/**
 * Edits one activity's appointment date without overwriting a newer one. Render
 * the owning component with the activity ID as its key, so a draft, its lock and
 * a late response never carry over to another activity.
 */
export function useScheduledDateEditor(
    activityProgressId: string,
    currentDate: Date | string | null,
): ScheduledDateEditor {
    const router = useRouter();
    const saveLock = useRef(false);
    const mounted = useRef(false);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [draft, setDraft] = useState<ScheduleDraft | null>(null);
    // A newer saved time learned from the server, used until the props change.
    const [known, setKnown] = useState<{ props: string | null; saved: string | null } | null>(null);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const propsDate = toScheduledDateBaseline(currentDate);
    // Drop it for good, or it would return if a later refresh shows the old date again.
    if (known && known.props !== propsDate) setKnown(null);
    const savedDate = known?.props === propsDate ? known.saved : propsDate;

    const finish = (saved: string | null): void => {
        setKnown({ props: propsDate, saved });
        setDraft(null);
        setError(null);
        router.refresh();
    };

    const save = async (): Promise<void> => {
        if (!draft || !draft.value || draft.conflict || saveLock.current) return;
        saveLock.current = true;
        setIsSaving(true);
        setError(null);
        try {
            const result = await updateScheduledDate(
                activityProgressId,
                draft.value,
                draft.baseline,
            );
            if (!mounted.current) return;
            const submitted = toScheduledDateBaseline(draft.value);
            // A retry after a lost response finds this exact date already saved.
            const alreadySaved =
                !result.success &&
                result.code === "STALE_DATA" &&
                result.latest.scheduledDate === submitted;
            if (result.success || alreadySaved) {
                finish(submitted);
            } else if (result.code === "STALE_DATA") {
                setDraft({ ...draft, conflict: result.latest });
            } else {
                setError(result.error || SAVE_ERROR);
                if (result.refreshRequired) router.refresh();
            }
        } catch {
            if (mounted.current) setError(SAVE_ERROR);
        } finally {
            saveLock.current = false;
            setIsSaving(false);
        }
    };

    return {
        savedDate,
        isEditing: draft !== null,
        value: draft?.value ?? "",
        isSaving,
        canSave: Boolean(draft?.value) && !draft?.conflict && !isSaving,
        conflict: draft?.conflict ?? null,
        error,
        open: () =>
            setDraft({
                value: toScheduledDateInputValue(savedDate),
                baseline: savedDate,
                conflict: null,
            }),
        change: (value) => {
            if (draft && !saveLock.current) setDraft({ ...draft, value });
        },
        cancel: () => {
            if (saveLock.current) return;
            if (draft?.conflict) {
                finish(draft.conflict.scheduledDate);
                return;
            }
            setDraft(null);
            setError(null);
        },
        save,
        keepDraft: () => {
            if (!draft?.conflict) return;
            setDraft({
                value: draft.value,
                baseline: draft.conflict.scheduledDate,
                conflict: null,
            });
        },
        acceptLatest: () => {
            if (draft?.conflict) finish(draft.conflict.scheduledDate);
        },
    };
}
