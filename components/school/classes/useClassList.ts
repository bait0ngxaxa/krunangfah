"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
    removeSchoolClass,
    updateSchoolClassStudentCount,
} from "@/lib/actions/school-setup.actions";
import type { SchoolClassItem } from "@/types/school-setup.types";
import {
    classActionFailure,
    mergeAddedClasses,
    settleClassAction,
} from "./class-action-client";
import type {
    ClassReveal,
    StudentCountSaveResult,
    UseClassListReturn,
} from "./types";
import { useBulkClassAdd } from "./useBulkClassAdd";
import { useSingleClassAdd } from "./useSingleClassAdd";

interface UseClassListParams {
    initialClasses: SchoolClassItem[];
    academicYearId?: string;
    /** Archived school-wide; lets the bulk result tell restores from adds. */
    archivedNames?: ReadonlySet<string>;
    onUpdate?: (classes: SchoolClassItem[]) => void;
    /** Added or restored names are active now, so no longer archived. */
    onClassesActivated?: (names: ReadonlyArray<string>) => void;
    onClassArchived?: (name: string) => void;
}

const COUNT_FAILURE = "อัปเดตจำนวนนักเรียนไม่สำเร็จ";
const NO_ARCHIVED_NAMES: ReadonlySet<string> = new Set();

/**
 * Term-scoped: the editor remounts this per term, so "just added" marks,
 * form state and bulk results never carry over to another term.
 */
export function useClassList({
    initialClasses,
    academicYearId,
    archivedNames = NO_ARCHIVED_NAMES,
    onUpdate,
    onClassesActivated,
    onClassArchived,
}: UseClassListParams): UseClassListReturn {
    const [classes, setClasses] = useOptimistic(
        initialClasses,
        (_, nextClasses: SchoolClassItem[]) => nextClasses,
    );
    // Only remove failures land here; adds and count edits report in place.
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [recentlyAddedIds, setRecentlyAddedIds] = useState<
        ReadonlySet<string>
    >(() => new Set());
    const [reveal, setReveal] = useState<ClassReveal | null>(null);
    const [, startTransition] = useTransition();
    // Rows save on blur, so several requests can be in flight at once. Each
    // result must patch the latest list, not the snapshot from when its
    // request started, or one save silently reverts another. The editor
    // remounts per term, so only this hook changes the list within a term.
    const latestClassesRef = useRef(initialClasses);

    function syncUpdate(
        derive: (latest: SchoolClassItem[]) => SchoolClassItem[],
    ): void {
        const updated = derive(latestClassesRef.current);
        latestClassesRef.current = updated;
        startTransition(() => {
            setClasses(updated);
            onUpdate?.(updated);
        });
    }

    function handleClassesAdded(added: SchoolClassItem[]): void {
        if (added.length === 0) return;
        const ids = added.map((schoolClass) => schoolClass.id);
        syncUpdate((latest) => mergeAddedClasses(latest, added));
        onClassesActivated?.(added.map((schoolClass) => schoolClass.name));
        setRecentlyAddedIds((previous) => new Set([...previous, ...ids]));
        setReveal((previous) => ({ ids, token: (previous?.token ?? 0) + 1 }));
    }

    const single = useSingleClassAdd({
        academicYearId,
        onAdded: handleClassesAdded,
    });
    const bulk = useBulkClassAdd({
        classes,
        archivedNames,
        academicYearId,
        onAdded: handleClassesAdded,
    });

    async function handleRemove(id: string, name: string): Promise<void> {
        setErrorMsg(null);
        const result = await settleClassAction(() => removeSchoolClass(id));
        if (!result.success) {
            setErrorMsg(result.message);
            toast.error(result.message || "ลบห้องเรียนไม่สำเร็จ");
            return;
        }
        syncUpdate((latest) => latest.filter((c) => c.id !== id));
        if (result.outcome === "archived") onClassArchived?.(name);
        // The server says whether the class was deleted or archived.
        toast.success(result.message || `ลบห้อง "${name}" สำเร็จ`);
    }

    async function handleUpdateStudentCount(
        id: string,
        name: string,
        expectedStudentCount: number,
    ): Promise<StudentCountSaveResult> {
        const result = await settleClassAction(() =>
            updateSchoolClassStudentCount(
                id,
                expectedStudentCount,
                academicYearId,
            ),
        );
        if (!result.success || !result.data) {
            const message = classActionFailure(result, COUNT_FAILURE);
            toast.error(message);
            return { ok: false, message };
        }

        const savedCount =
            result.data.expectedStudentCount ?? expectedStudentCount;
        syncUpdate((latest) =>
            latest.map((c) =>
                c.id === id ? { ...c, expectedStudentCount: savedCount } : c,
            ),
        );
        toast.success(`อัปเดตจำนวนนักเรียนห้อง "${name}" สำเร็จ`);
        return { ok: true, expectedStudentCount: savedCount };
    }

    return {
        classes,
        errorMsg,
        recentlyAddedIds,
        reveal,
        single,
        bulk,
        handleRemove,
        handleUpdateStudentCount,
    };
}
