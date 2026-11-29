"use client";

import {
    ROOM_COUNT_RANGE_MESSAGE,
    type BulkAddPreview,
} from "../bulk-class-plan";
import type { ArchiveCheckStatus } from "../useArchivedClassNames";

interface BulkAddPreviewListProps {
    preview: BulkAddPreview;
    archiveCheck: ArchiveCheckStatus;
    targetTermLabel?: string;
}

const CHIP = "rounded-full border px-2 py-0.5";

/** The pre-action expectation; the result block stays the post-action truth. */
export function BulkAddPreviewList({
    preview,
    archiveCheck,
    targetTermLabel,
}: BulkAddPreviewListProps) {
    const { newNames, existing, restore, roomCountInvalid } = preview;
    if (roomCountInvalid) {
        return (
            <p role="alert" className="mt-2 pl-1 text-xs text-red-600">
                {ROOM_COUNT_RANGE_MESSAGE}
            </p>
        );
    }
    if (newNames.length + existing.length + restore.length === 0) return null;

    return (
        <div className="mt-2 space-y-1.5 pl-1 text-xs">
            {targetTermLabel && (
                <p className="text-gray-500">จะบันทึกลงใน {targetTermLabel}</p>
            )}
            <PreviewGroup
                label="ใหม่"
                names={newNames}
                chipClassName="bg-[var(--brand-primary-soft)] border-cyan-200 text-gray-700"
            />
            <PreviewGroup
                label="มีอยู่แล้ว · ข้าม"
                names={existing}
                chipClassName="bg-gray-50 border-gray-200 text-gray-500"
            />
            <PreviewGroup
                label="เคยลบไว้ · จะกู้คืนพร้อมข้อมูลเทอมก่อน"
                names={restore}
                chipClassName="bg-amber-50 text-amber-800 border-amber-200"
            />
            {archiveCheck === "loading" && (
                <p className="text-gray-500">กำลังตรวจห้องในคลัง…</p>
            )}
            {archiveCheck === "unavailable" && (
                <p className="text-gray-500">
                    ตรวจห้องในคลังไม่ได้ ห้องที่เคยลบอาจถูกกู้คืน
                </p>
            )}
        </div>
    );
}

function PreviewGroup({
    label,
    names,
    chipClassName,
}: {
    label: string;
    names: string[];
    chipClassName: string;
}) {
    if (names.length === 0) return null;

    return (
        <div>
            <p className="mb-1 font-semibold text-gray-600">
                {label} ({names.length})
            </p>
            <ul aria-label={label} className="flex flex-wrap gap-1">
                {names.map((name) => (
                    <li key={name} className={`${CHIP} ${chipClassName}`}>
                        {name}
                    </li>
                ))}
            </ul>
        </div>
    );
}
