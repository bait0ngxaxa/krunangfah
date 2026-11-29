"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { addSchoolClass } from "@/lib/actions/school-setup.actions";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import {
    formatStudentCountRange,
    parseStudentCount,
} from "@/lib/utils/school-class-count";
import type { SchoolClassItem } from "@/types/school-setup.types";
import { ADD_FAILURE } from "./bulk-class-plan";
import { classActionFailure, settleClassAction } from "./class-action-client";
import type { SingleClassAddState } from "./types";

interface UseSingleClassAddParams {
    academicYearId?: string;
    onAdded: (added: SchoolClassItem[]) => void;
}

export function useSingleClassAdd({
    academicYearId,
    onAdded,
}: UseSingleClassAddParams): SingleClassAddState {
    const [inputValue, setInputValue] = useState("");
    const [studentCountValue, setStudentCountValue] = useState("");
    const [isAdding, setIsAdding] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // State updates are async; the ref blocks a second click or Enter at once.
    const inFlightRef = useRef(false);

    async function handleAdd(): Promise<void> {
        if (inFlightRef.current) return;
        const name = inputValue.trim();
        if (!name) return;

        const max = INPUT_LIMITS.school.classStudentCount;
        const studentCount = parseStudentCount(studentCountValue, max);
        if (studentCount === null) {
            setError(`จำนวนนักเรียน${formatStudentCountRange(max)}`);
            return;
        }

        inFlightRef.current = true;
        setIsAdding(true);
        setError(null);
        try {
            const result = await settleClassAction(() =>
                addSchoolClass(name, studentCount, academicYearId),
            );
            if (!result.success || !result.data) {
                const message = classActionFailure(result, ADD_FAILURE);
                setError(message);
                toast.error(message);
                return;
            }
            onAdded([result.data]);
            toast.success(`เพิ่มห้อง "${result.data.name}" สำเร็จ`);
            setInputValue("");
            setStudentCountValue("");
        } finally {
            inFlightRef.current = false;
            setIsAdding(false);
        }
    }

    return {
        inputValue,
        studentCountValue,
        isAdding,
        error,
        setInputValue,
        setStudentCountValue,
        handleAdd,
    };
}
