"use client";

import { Loader2, Zap } from "lucide-react";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import { MAX_BULK_ROOMS } from "../bulk-class-plan";
import type { BulkClassAdderProps } from "../types";
import { BulkAddPreviewList } from "./BulkAddPreviewList";
import { BulkAddResultBlock } from "./BulkAddResultBlock";

const FIELD_LABEL = "text-xs font-semibold text-slate-600";
const FIELD_INPUT =
    "w-full px-3 py-2 border-2 border-gray-200 rounded-xl text-sm outline-none focus:border-[var(--brand-primary)] bg-white shadow-sm text-gray-900 placeholder:text-gray-400 transition-colors";

export function BulkClassAdder({
    bulkGrade,
    bulkCount,
    bulkStudentCount,
    isAdding,
    error,
    result,
    preview,
    archiveCheck,
    targetTermLabel,
    setBulkGrade,
    setBulkCount,
    setBulkStudentCount,
    handleBulkAdd,
    handleRetryFailed,
}: BulkClassAdderProps) {
    const writeCount = preview.newNames.length + preview.restore.length;
    const hasPreview = writeCount + preview.existing.length > 0;
    const idleLabel = hasPreview ? `สร้าง ${writeCount} ห้อง` : "สร้างห้อง";

    return (
        <div className="p-4 bg-cyan-50/40 rounded-2xl border-2 border-cyan-100">
            <div className="flex items-center gap-2 mb-3">
                <div className="w-7 h-7 rounded-lg bg-white border border-cyan-500 flex items-center justify-center">
                    <Zap className="w-3.5 h-3.5 text-cyan-500" />
                </div>
                <div>
                    <h3 className="text-sm font-bold text-gray-700">
                        เพิ่มแบบทีเดียวหลายห้อง
                    </h3>
                    <p className="text-[11px] text-gray-400">
                        ใส่ระดับชั้น + จำนวนทับ
                        แล้วระบบสร้างห้องเรียนให้เลย
                    </p>
                </div>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                <div className="grid flex-1 min-w-[100px] gap-1.5">
                    <label htmlFor="bulk-class-grade" className={FIELD_LABEL}>
                        ระดับชั้น
                    </label>
                    <input
                        id="bulk-class-grade"
                        type="text"
                        value={bulkGrade}
                        maxLength={INPUT_LIMITS.school.className}
                        onChange={(e) => setBulkGrade(e.target.value)}
                        placeholder="เช่น ม.1"
                        className={FIELD_INPUT}
                    />
                </div>
                <div className="grid w-28 gap-1.5">
                    <label htmlFor="bulk-class-rooms" className={FIELD_LABEL}>
                        จำนวนทับ
                    </label>
                    <input
                        id="bulk-class-rooms"
                        type="number"
                        value={bulkCount}
                        onChange={(e) => setBulkCount(e.target.value)}
                        min={1}
                        max={MAX_BULK_ROOMS}
                        placeholder="เช่น 5"
                        className={FIELD_INPUT}
                    />
                </div>
                <div className="grid w-32 gap-1.5">
                    <label
                        htmlFor="bulk-class-student-count"
                        className={FIELD_LABEL}
                    >
                        นร./ห้อง *
                    </label>
                    <input
                        id="bulk-class-student-count"
                        type="number"
                        value={bulkStudentCount}
                        onChange={(e) => setBulkStudentCount(e.target.value)}
                        min={1}
                        max={INPUT_LIMITS.school.classStudentCount}
                        placeholder="เช่น 30"
                        className={FIELD_INPUT}
                    />
                </div>
                <button
                    type="button"
                    onClick={() => void handleBulkAdd()}
                    disabled={isAdding || writeCount === 0}
                    className="flex items-center justify-center gap-1.5 px-4 py-2 bg-cyan-500 hover:bg-cyan-600 text-[var(--brand-on-primary)] rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-sm disabled:cursor-not-allowed disabled:opacity-70"
                >
                    {isAdding && (
                        <Loader2
                            className="w-4 h-4 animate-spin"
                            aria-hidden="true"
                        />
                    )}
                    {isAdding ? "กำลังสร้าง…" : idleLabel}
                </button>
            </div>
            <BulkAddPreviewList
                preview={preview}
                archiveCheck={archiveCheck}
                targetTermLabel={targetTermLabel}
            />
            {error && (
                <p role="alert" className="mt-2 pl-1 text-xs text-red-600">
                    {error}
                </p>
            )}
            {result && (
                <BulkAddResultBlock
                    result={result}
                    isRetrying={isAdding}
                    onRetryFailed={handleRetryFailed}
                />
            )}
        </div>
    );
}
