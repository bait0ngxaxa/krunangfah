import { getActionLabel, toUiAction } from "./labels";
import type { DataManagementEventItem } from "./types";

export function EventRow({
    event,
    compact = false,
}: {
    event: DataManagementEventItem;
    compact?: boolean;
}) {
    return (
        <div className="rounded-xl border border-subtle bg-gray-50 p-3">
            <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-heading">
                    {getActionLabel(toUiAction(event.action))}
                </p>
                <p className="text-xs text-muted-on-tint">
                    {event.createdAt.toLocaleString("th-TH")}
                </p>
            </div>
            {!compact ? (
                <p className="mt-1 text-xs text-body">{event.targetLabel}</p>
            ) : null}
            <p className="mt-1 text-xs font-medium text-body">
                ทำรายการโดย {event.actorEmail ?? "ไม่พบอีเมลผู้ทำรายการ"}
            </p>
            <p className="mt-1 text-xs leading-5 text-body">
                {event.reason}
            </p>
        </div>
    );
}
