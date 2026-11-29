"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { addSchoolClass } from "@/lib/actions/school-setup.actions";
import type { SchoolClassItem } from "@/types/school-setup.types";
import {
    partitionBulkResponses,
    planBulkAdd,
    type BulkBatchOutcome,
} from "./bulk-class-plan";
import { settleClassAction } from "./class-action-client";
import type { BulkAddResult, BulkClassAddState } from "./types";

interface UseBulkClassAddParams {
    classes: ReadonlyArray<SchoolClassItem>;
    academicYearId?: string;
    onAdded: (added: SchoolClassItem[]) => void;
}

export function useBulkClassAdd({
    classes,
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
    // The retry reuses the count of the batch that failed, not today's input.
    const lastStudentCountRef = useRef<number | null>(null);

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
        lastStudentCountRef.current = plan.studentCount;

        await withInFlight(async () => {
            const outcome = await runBatch(plan.toAdd, plan.studentCount);
            finish({
                added: outcome.added.map((c) => c.name),
                existing: plan.existing,
                failed: outcome.failed,
            });
        });
    }

    async function handleRetryFailed(): Promise<void> {
        const previous = result;
        const studentCount = lastStudentCountRef.current;
        if (inFlightRef.current || !previous || studentCount === null) return;
        const names = previous.failed.map((failure) => failure.name);
        if (names.length === 0) return;

        await withInFlight(async () => {
            const outcome = await runBatch(names, studentCount);
            finish({
                added: [...previous.added, ...outcome.added.map((c) => c.name)],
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

function toastBulkSummary({ added, existing, failed }: BulkAddResult): void {
    if (failed.length === 0 && added.length > 0) {
        toast.success(`สร้างห้องเรียนสำเร็จ ${added.length} ห้อง`);
        return;
    }
    if (failed.length > 0 && added.length > 0) {
        toast.warning(
            `สร้างสำเร็จ ${added.length} ห้อง ไม่สำเร็จ ${failed.length} ห้อง`,
        );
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
