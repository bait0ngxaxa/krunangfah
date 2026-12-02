"use client";

import type { BulkAddResult } from "../types";

interface BulkAddResultBlockProps {
    result: BulkAddResult;
    isRetrying: boolean;
    onRetryFailed: () => Promise<void>;
}

/** The post-action truth: what was added, restored, skipped and rejected, per name. */
export function BulkAddResultBlock({
    result,
    isRetrying,
    onRetryFailed,
}: BulkAddResultBlockProps) {
    const { added, restored, existing, failed } = result;

    return (
        <div
            role="status"
            className="mt-2 space-y-1 rounded-xl bg-surface border border-cyan-100 p-3 text-xs"
        >
            {added.length > 0 && (
                <p className="text-emerald-700">
                    เพิ่มแล้ว {added.length} ห้อง: {added.join(", ")}
                </p>
            )}
            {restored.length > 0 && (
                <p className="text-amber-800">
                    กู้คืนแล้ว {restored.length} ห้อง: {restored.join(", ")}
                </p>
            )}
            {existing.length > 0 && (
                <p className="text-muted-on-tint">
                    มีอยู่แล้ว {existing.length} ห้อง (ไม่ได้แก้จำนวน):{" "}
                    {existing.join(", ")}
                </p>
            )}
            {failed.length > 0 && (
                <div className="text-red-600">
                    <p>ไม่สำเร็จ {failed.length} ห้อง:</p>
                    <ul className="pl-3">
                        {failed.map((failure) => (
                            <li key={failure.name}>
                                {failure.name} — {failure.message}
                            </li>
                        ))}
                    </ul>
                    <button
                        type="button"
                        onClick={() => void onRetryFailed()}
                        disabled={isRetrying}
                        className="mt-1 font-semibold text-red-700 underline-offset-2 hover:underline cursor-pointer disabled:cursor-not-allowed disabled:text-disabled-text"
                    >
                        ลองเพิ่มห้องที่ไม่สำเร็จอีกครั้ง
                    </button>
                </div>
            )}
        </div>
    );
}
