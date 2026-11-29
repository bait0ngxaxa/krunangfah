"use client";

import { useRef, useState } from "react";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import { resolveStudentCountCommit } from "@/lib/utils/school-class-count";
import type { SchoolClassItem } from "@/types/school-setup.types";
import type { ClassGroupListProps } from "./types";

export type StudentCountStatus =
    | { kind: "idle" }
    | { kind: "invalid" }
    | { kind: "saving" }
    | { kind: "saved"; savedAt: Date }
    | {
          kind: "error";
          message: string;
          serverValue: number | null;
          /** The draft that failed, so a plain re-blur does not resend it. */
          attempted: string;
      };

export interface StudentCountDraft {
    draft: string;
    status: StudentCountStatus;
    setDraft: (value: string) => void;
    commit: () => void;
    retry: () => void;
    revert: () => void;
}

const IDLE: StudentCountStatus = { kind: "idle" };
const UNEXPECTED_FAILURE = "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ";

function toDraft(count: number | null): string {
    return count === null ? "" : String(count);
}

export function useStudentCountDraft(
    schoolClass: SchoolClassItem,
    onSave: ClassGroupListProps["onStudentCountChange"],
): StudentCountDraft {
    const savedCount = schoolClass.expectedStudentCount;
    const [draft, setDraftValue] = useState(() => toDraft(savedCount));
    const [status, setStatus] = useState<StudentCountStatus>(IDLE);
    const inFlightRef = useRef(false);

    async function save(value: number, attempted: string): Promise<void> {
        if (inFlightRef.current) return;
        inFlightRef.current = true;
        setStatus({ kind: "saving" });
        try {
            const result = await onSave(schoolClass.id, schoolClass.name, value);
            if (result.ok) {
                setDraftValue(String(result.expectedStudentCount));
                setStatus({ kind: "saved", savedAt: new Date() });
                return;
            }
            setStatus({
                kind: "error",
                message: result.message,
                serverValue: savedCount,
                attempted,
            });
        } catch {
            setStatus({
                kind: "error",
                message: UNEXPECTED_FAILURE,
                serverValue: savedCount,
                attempted,
            });
        } finally {
            inFlightRef.current = false;
        }
    }

    function submit(isRetry: boolean): void {
        if (status.kind === "saving") return;
        if (!isRetry && status.kind === "error" && draft === status.attempted) {
            return;
        }
        const decision = resolveStudentCountCommit(
            draft,
            savedCount,
            INPUT_LIMITS.school.classStudentCount,
        );
        if (decision.kind === "none") return;
        if (decision.kind === "revert") {
            setDraftValue(toDraft(savedCount));
            setStatus(IDLE);
            return;
        }
        if (decision.kind === "invalid") {
            setStatus({ kind: "invalid" });
            return;
        }
        void save(decision.value, draft);
    }

    return {
        draft,
        status,
        setDraft: (value) => {
            setDraftValue(value);
            setStatus(IDLE);
        },
        commit: () => submit(false),
        retry: () => submit(true),
        revert: () => {
            setDraftValue(toDraft(savedCount));
            setStatus(IDLE);
        },
    };
}
