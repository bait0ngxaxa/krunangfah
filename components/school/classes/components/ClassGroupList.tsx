"use client";

import { useState } from "react";
import { ChevronDown, LayoutGrid } from "lucide-react";
import { sumExpectedStudentCounts } from "@/lib/utils/school-class-count";
import type {
    ClassGroupListProps,
    ClassReveal,
    SchoolClassItem,
} from "../types";
import { ClassItemRow } from "./ClassItemRow";

interface ClassGroup {
    grade: string;
    items: SchoolClassItem[];
    expectedStudentCount: number;
}

const NO_RECENT_IDS: ReadonlySet<string> = new Set();

export function ClassGroupList({
    classes,
    readOnly,
    termKey = "default",
    recentlyAddedIds = NO_RECENT_IDS,
    reveal = null,
    onRemove,
    onStudentCountChange,
}: ClassGroupListProps) {
    const totalExpectedStudents = sumExpectedStudentCounts(classes);

    const groups = groupClassesByGrade(classes);

    return (
        <div className="p-4 bg-canvas/50 rounded-2xl border-2 border-subtle">
            <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-surface border border-gray-400 flex items-center justify-center">
                        <LayoutGrid className="w-3.5 h-3.5 text-muted-on-tint" />
                    </div>
                    <h3 className="text-sm font-bold text-body">
                        ห้องเรียนที่มีอยู่แล้ว
                    </h3>
                </div>
                <span className="text-xs text-muted-on-tint font-medium bg-surface px-2.5 py-1 rounded-full border border-subtle">
                    {classes.length} ห้อง / {totalExpectedStudents} คน
                </span>
            </div>

            {classes.length === 0 ? (
                <p className="text-sm text-muted-on-tint text-center py-6">
                    ยังไม่มีห้องเรียน — เพิ่มด้านบนได้เลย
                </p>
            ) : (
                <div className="grid gap-2">
                    {groups.map((group) => (
                        <ClassGroupPanel
                            key={`${termKey}:${group.grade}`}
                            group={group}
                            readOnly={readOnly}
                            termKey={termKey}
                            defaultOpen={groups.length <= 3}
                            recentlyAddedIds={recentlyAddedIds}
                            reveal={reveal}
                            onRemove={onRemove}
                            onStudentCountChange={onStudentCountChange}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}

function groupClassesByGrade(classes: SchoolClassItem[]): ClassGroup[] {
    return Array.from(
        classes.reduce<Map<string, SchoolClassItem[]>>((acc, schoolClass) => {
            const slashIdx = schoolClass.name.indexOf("/");
            const prefix =
                slashIdx > 0
                    ? schoolClass.name.slice(0, slashIdx)
                    : schoolClass.name;
            const group = acc.get(prefix) ?? [];
            group.push(schoolClass);
            acc.set(prefix, group);
            return acc;
        }, new Map()),
    )
        .sort(([a], [b]) => a.localeCompare(b, "th"))
        .map(([grade, items]) => ({
            grade,
            items,
            expectedStudentCount: sumExpectedStudentCounts(items),
        }));
}

function groupHasRevealed(group: ClassGroup, reveal: ClassReveal | null): boolean {
    if (!reveal) return false;
    const revealedIds = new Set(reveal.ids);
    return group.items.some((item) => revealedIds.has(item.id));
}

function useGroupOpenState(
    group: ClassGroup,
    defaultOpen: boolean,
    reveal: ClassReveal | null,
): [boolean, (open: boolean) => void] {
    const [isOpen, setIsOpen] = useState(
        () => defaultOpen || groupHasRevealed(group, reveal),
    );
    const [seenToken, setSeenToken] = useState(reveal?.token ?? null);

    // A class added into a collapsed group must not land out of sight. The
    // user can still collapse the group again afterwards.
    if (reveal && reveal.token !== seenToken) {
        setSeenToken(reveal.token);
        if (groupHasRevealed(group, reveal)) setIsOpen(true);
    }

    return [isOpen, setIsOpen];
}

function ClassGroupPanel({
    group,
    readOnly,
    termKey,
    defaultOpen,
    recentlyAddedIds,
    reveal,
    onRemove,
    onStudentCountChange,
}: {
    group: ClassGroup;
    readOnly: boolean;
    termKey: string;
    defaultOpen: boolean;
    recentlyAddedIds: ReadonlySet<string>;
    reveal: ClassReveal | null;
    onRemove: ClassGroupListProps["onRemove"];
    onStudentCountChange: ClassGroupListProps["onStudentCountChange"];
}) {
    const [isOpen, setIsOpen] = useGroupOpenState(group, defaultOpen, reveal);
    const firstRevealedId = reveal?.ids[0];

    return (
        <details
            className="group rounded-xl border border-subtle bg-surface shadow-sm"
            open={isOpen}
            onToggle={(event) => setIsOpen(event.currentTarget.open)}
        >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                    <p className="text-sm font-bold text-heading">
                        {group.grade}
                    </p>
                    <p className="text-xs text-muted-on-tint">
                        {group.items.length} ห้อง /{" "}
                        {group.expectedStudentCount} คน
                    </p>
                </div>
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-on-tint transition-transform group-open:rotate-180" />
            </summary>
            <div className="border-t border-subtle px-3 pb-3 pt-2">
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {group.items.map((schoolClass) => (
                        <ClassItemRow
                            key={`${termKey}:${schoolClass.id}`}
                            schoolClass={schoolClass}
                            readOnly={readOnly}
                            isRecentlyAdded={recentlyAddedIds.has(
                                schoolClass.id,
                            )}
                            revealToken={
                                firstRevealedId === schoolClass.id
                                    ? (reveal?.token ?? null)
                                    : null
                            }
                            onRemove={onRemove}
                            onStudentCountChange={onStudentCountChange}
                        />
                    ))}
                </div>
            </div>
        </details>
    );
}
