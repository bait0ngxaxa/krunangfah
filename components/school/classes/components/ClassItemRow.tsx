"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import {
    CLASS_NOT_IN_TERM_LABEL,
    formatClassStudentCount,
} from "@/lib/utils/school-class-count";
import type { ClassGroupListProps, SchoolClassItem } from "../types";
import {
    useStudentCountDraft,
    type StudentCountDraft,
} from "../useStudentCountDraft";
import { StudentCountStatusLine } from "./StudentCountStatusLine";

interface ClassItemRowProps {
    schoolClass: SchoolClassItem;
    readOnly: boolean;
    isRecentlyAdded: boolean;
    /** Set on the first row of the latest add; each new token scrolls once. */
    revealToken: number | null;
    onRemove: ClassGroupListProps["onRemove"];
    onStudentCountChange: ClassGroupListProps["onStudentCountChange"];
}

export function ClassItemRow({
    schoolClass,
    readOnly,
    isRecentlyAdded,
    revealToken,
    onRemove,
    onStudentCountChange,
}: ClassItemRowProps) {
    const rowRef = useRef<HTMLDivElement>(null);
    const statusId = useId();
    const count = useStudentCountDraft(schoolClass, onStudentCountChange);
    const hasProblem =
        count.status.kind === "error" || count.status.kind === "invalid";

    useEffect(() => {
        if (revealToken === null) return;
        rowRef.current?.scrollIntoView?.({ block: "nearest" });
    }, [revealToken]);

    return (
        <div
            ref={rowRef}
            className={`min-h-10 rounded-lg border px-3 py-2 ${
                hasProblem ? "border-red-200" : "border-subtle"
            } ${isRecentlyAdded ? "bg-selection" : "bg-canvas"}`}
        >
            <div className="flex min-h-6 flex-wrap items-center justify-between gap-2 lg:flex-nowrap">
                <span className="flex min-w-0 items-center gap-1.5">
                    <span className="min-w-0 wrap-anywhere text-sm font-bold text-body lg:truncate">
                        {schoolClass.name}
                    </span>
                    {isRecentlyAdded && (
                        <span className="shrink-0 rounded-full bg-surface px-1.5 text-xs font-semibold text-body">
                            เพิ่งเพิ่ม
                        </span>
                    )}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                    {readOnly ? (
                        <span className="text-xs font-semibold text-muted-on-tint">
                            {formatClassStudentCount(
                                schoolClass.expectedStudentCount,
                            )}
                        </span>
                    ) : (
                        <StudentCountInput
                            schoolClass={schoolClass}
                            count={count}
                            statusId={statusId}
                        />
                    )}
                    {!readOnly && (
                        <button
                            type="button"
                            onClick={() =>
                                onRemove(schoolClass.id, schoolClass.name)
                            }
                            className="inline-flex items-center justify-center rounded-md p-1 text-muted-on-tint max-lg:size-11 max-lg:focus-visible:ring-2 transition-colors hover:bg-red-50 hover:text-red-500"
                            title="ลบห้อง"
                            aria-label={`ลบห้อง ${schoolClass.name}`}
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    )}
                </div>
            </div>
            {!readOnly && (
                <StudentCountStatusLine
                    id={statusId}
                    status={count.status}
                    onRetry={count.retry}
                    onRevert={count.revert}
                />
            )}
        </div>
    );
}

function StudentCountInput({
    schoolClass,
    count,
    statusId,
}: {
    schoolClass: SchoolClassItem;
    count: StudentCountDraft;
    statusId: string;
}) {
    const { status } = count;
    const isAbsentFromTerm = schoolClass.expectedStudentCount === null;
    const isInvalid = status.kind === "invalid";

    return (
        <div className="flex items-center gap-1">
            {isAbsentFromTerm && (
                <span className="text-xs font-semibold text-muted-on-tint">
                    {CLASS_NOT_IN_TERM_LABEL}
                </span>
            )}
            {/* Saving a count for an absent class is the explicit way to add it to this term. */}
            <input
                type="number"
                min={1}
                max={INPUT_LIMITS.school.classStudentCount}
                value={count.draft}
                disabled={status.kind === "saving"}
                placeholder={isAbsentFromTerm ? "-" : undefined}
                aria-label={`จำนวนนักเรียน ${schoolClass.name}`}
                aria-invalid={isInvalid || status.kind === "error"}
                aria-describedby={statusId}
                onChange={(event) => count.setDraft(event.target.value)}
                onBlur={count.commit}
                onKeyDown={(event) => {
                    if (event.key !== "Enter") {
                        return;
                    }
                    event.preventDefault();
                    event.currentTarget.blur();
                }}
                className={`w-14 rounded-lg border max-lg:min-h-11 ${
                    isInvalid ? "border-danger focus:border-danger" : "border-control focus:border-focus"
                } bg-surface px-2 py-1 text-center text-xs font-semibold text-heading outline-none focus:ring-2 focus:ring-focus disabled:border-disabled-border disabled:bg-disabled-surface disabled:text-disabled-text`}
            />
            <span className="text-xs font-semibold text-muted-on-tint">คน</span>
        </div>
    );
}
