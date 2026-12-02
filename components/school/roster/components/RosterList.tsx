"use client";

import { RosterItem } from "./RosterItem";
import type { RosterListProps } from "../types";

export function RosterList({
    roster,
    editingId,
    readOnly,
    onEdit,
    onRemove,
}: RosterListProps) {
    const pendingCount = roster.filter((t) => t.status === "pending").length;

    return (
        <div className="space-y-2">
            <p className="text-xs text-muted-on-tint font-medium">
                รายชื่อครูทั้งหมด ({roster.length} คน
                {pendingCount > 0 && ` • รอตอบรับ ${pendingCount} คน`})
            </p>
            <div className="space-y-1.5 lg:max-h-64 lg:overflow-y-auto lg:pr-1">
                {roster.map((t) => (
                    <RosterItem
                        key={t.id}
                        teacher={t}
                        isEditing={editingId === t.id}
                        readOnly={readOnly}
                        onEdit={onEdit}
                        onRemove={onRemove}
                    />
                ))}
            </div>
        </div>
    );
}
