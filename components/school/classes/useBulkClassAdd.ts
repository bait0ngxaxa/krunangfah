"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { addSchoolClass } from "@/lib/actions/school-setup.actions";
import type { SchoolClassItem } from "@/types/school-setup.types";
import {
    partitionBulkResponses,
    planBulkAdd,
    splitRestoredNames,
    type BulkBatchOutcome,
} from "./bulk-class-plan";
import { settleClassAction } from "./class-action-client";
import type { BulkAddResult, BulkClassAddState } from "./types";

interface UseBulkClassAddParams {
    classes: ReadonlyArray<SchoolClassItem>;
    /** Names archived school-wide, as the preview shows them. */
    archivedNames: ReadonlySet<string>;
    academicYearId?: string;
    onAdded: (added: SchoolClassItem[]) => void;
}

interface BatchContext {
    studentCount: number;
    /**
     * Taken at click time: a restore marks the name active, so the live set
     * no longer knows it was archived when the result (or a retry) is shown.
     */
    archivedAtClick: ReadonlySet<string>;
}

export function useBulkClassAdd({
    classes,
    archivedNames,
    academicYearId,
    onAdded,
}: UseBulkClassAddParams): BulkClassAddState {
    const [bulkGrade, setGrade] = useState("");
    const [bulkCount, setCount] = useState("");
    const [bulkStudentCount, setStudentCount] = useState("");
    const [isAdding, setIsAdding] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<BulkAddResult | null>(null);
    const inFlightRef = useRef(false);
    // The retry reuses the batch that failed, not today's input.
    const lastBatchRef = useRef<BatchContext | null>(null);

    function editInput(setter: (value: string) => void) {
        return (value: string): void => {
            setter(value);
            setResult(null);
            setError(null);
        };
    }

    async function runBatch(
        names: string[],
        studentCount: number,
    ): Promise<BulkBatchOutcome> {
        // Parallel on purpose; each response is mapped back to its name.
        const attempts = await Promise.all(
            names.map(async (name) => ({
                name,
                response: await settleClassAction(() =>
                    addSchoolClass(name, studentCount, academicYearId),
                ),
            })),
        );
        const outcome = partitionBulkResponses(attempts);
        onAdded(outcome.added);
        return outcome;
    }

    async function withInFlight(task: () => Promise<void>): Promise<void> {
        inFlightRef.current = true;
        setIsAdding(true);
        try {
            await task();
        } finally {
            inFlightRef.current = false;
            setIsAdding(false);
        }
    }

    function finish(next: BulkAddResult): void {
        setResult(next);
        toastBulkSummary(next);
        if (next.failed.length > 0) return;
        // Raw setters: clearing the form must not also clear the result block.
        setGrade("");
        setCount("");
        setStudentCount("");
    }

    async function handleBulkAdd(): Promise<void> {
        if (inFlightRef.current) return;
        const plan = planBulkAdd({
            grade: bulkGrade,
            roomCount: bulkCount,
            studentCount: bulkStudentCount,
            existingNames: new Set(classes.map((c) => c.name)),
        });
        if (!plan.ok) {
            setError(plan.message);
            return;
        }
        setError(null);
        const batch: BatchContext = {
            studentCount: plan.studentCount,
            archivedAtClick: new Set(archivedNames),
        };
        lastBatchRef.current = batch;

        await withInFlight(async () => {
            const outcome = await runBatch(plan.toAdd, batch.studentCount);
            finish({
                ...splitRestoredNames(
                    outcome.added.map((c) => c.name),
                    batch.archivedAtClick,
                ),
                existing: plan.existing,
                failed: outcome.failed,
            });
        });
    }

    async function handleRetryFailed(): Promise<void> {
        const previous = result;
        const batch = lastBatchRef.current;
        if (inFlightRef.current || !previous || batch === null) return;
        const names = previous.failed.map((failure) => failure.name);
        if (names.length === 0) return;

        await withInFlight(async () => {
            const outcome = await runBatch(names, batch.studentCount);
            const succeeded = splitRestoredNames(
                outcome.added.map((c) => c.name),
                batch.archivedAtClick,
            );
            finish({
                added: [...previous.added, ...succeeded.added],
                restored: [...previous.restored, ...succeeded.restored],
                existing: previous.existing,
                failed: outcome.failed,
            });
        });
    }

    return {
        bulkGrade,
        bulkCount,
        bulkStudentCount,
        isAdding,
        error,
        result,
        setBulkGrade: editInput(setGrade),
        setBulkCount: editInput(setCount),
        setBulkStudentCount: editInput(setStudentCount),
        handleBulkAdd,
        handleRetryFailed,
    };
}

function describeSucceeded(added: number, restored: number): string {
    const parts = [
        added > 0 ? `${added} ห้อง` : null,
        restored > 0 ? `กู้คืน ${restored} ห้อง` : null,
    ];
    return parts.filter((part) => part !== null).join(" ");
}

function toastBulkSummary({
    added,
    restored,
    existing,
    failed,
}: BulkAddResult): void {
    const hasSucceeded = added.length + restored.length > 0;
    const succeeded = describeSucceeded(added.length, restored.length);
    if (failed.length === 0 && hasSucceeded) {
        toast.success(`สร้างห้องเรียนสำเร็จ ${succeeded}`);
        return;
    }
    if (failed.length > 0 && hasSucceeded) {
        toast.warning(`สร้างสำเร็จ ${succeeded} ไม่สำเร็จ ${failed.length} ห้อง`);
        return;
    }
    if (failed.length > 0) {
        toast.error(`สร้างห้องเรียนไม่สำเร็จ ${failed.length} ห้อง`);
        return;
    }
    if (existing.length > 0) {
        toast.info("ห้องเรียนทั้งหมดในชุดนี้มีอยู่แล้ว");
    }
}
