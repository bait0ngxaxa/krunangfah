"use client";

import type { KeyboardEvent } from "react";
import { Loader2, Plus } from "lucide-react";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import type { SingleClassAdderProps } from "../types";

const FIELD_LABEL = "text-xs font-semibold text-slate-600";

function nameHint(
    status: SingleClassAdderProps["nameStatus"],
    archiveCheck: SingleClassAdderProps["archiveCheck"],
): { text: string; className: string } | null {
    if (status === "existing") {
        return { text: "มีห้องนี้อยู่แล้ว", className: "text-gray-500" };
    }
    if (status === "restore") {
        return {
            text: "ห้องนี้เคยลบไว้ จะกู้คืนพร้อมข้อมูลเทอมก่อน",
            className: "text-amber-800",
        };
    }
    // Until the archive check lands, "new" may really be a restore.
    if (status === "new" && archiveCheck === "loading") {
        return { text: "กำลังตรวจห้องในคลัง…", className: "text-gray-500" };
    }
    return null;
}

export function SingleClassAdder({
    inputValue,
    studentCountValue,
    isAdding,
    error,
    nameStatus,
    archiveCheck,
    setInputValue,
    setStudentCountValue,
    handleAdd,
}: SingleClassAdderProps) {
    const isBlocked = isAdding || nameStatus === "existing";
    const hint = nameHint(nameStatus, archiveCheck);

    function submitOnEnter(event: KeyboardEvent<HTMLInputElement>): void {
        if (event.key !== "Enter") return;
        event.preventDefault();
        if (!isBlocked) void handleAdd();
    }

    return (
        <div className="p-4 bg-white rounded-2xl border-2 border-gray-100">
            <div className="flex items-center gap-2 mb-3">
                <div className="w-7 h-7 rounded-lg bg-white border border-[var(--brand-primary)] flex items-center justify-center">
                    <Plus className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                </div>
                <h3 className="text-sm font-bold text-gray-700">
                    เพิ่มแบบกำหนดเอง
                </h3>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                <div className="grid w-full gap-1.5 sm:flex-1">
                    <label htmlFor="single-class-name" className={FIELD_LABEL}>
                        ชื่อห้อง
                    </label>
                    <input
                        id="single-class-name"
                        type="text"
                        value={inputValue}
                        maxLength={INPUT_LIMITS.school.className}
                        onChange={(e) => setInputValue(e.target.value)}
                        onKeyDown={submitOnEnter}
                        placeholder="เช่น ม.1/1, ป.6/2, ห้องพิเศษ..."
                        aria-describedby={hint ? "single-class-name-hint" : undefined}
                        className="w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl focus:border-[var(--brand-primary)] outline-none bg-white text-sm text-gray-900 placeholder:text-gray-400 transition-colors"
                    />
                </div>
                <div className="grid w-full gap-1.5 sm:w-40">
                    <label
                        htmlFor="single-class-student-count"
                        className={FIELD_LABEL}
                    >
                        จำนวนนักเรียน *
                    </label>
                    <input
                        id="single-class-student-count"
                        type="number"
                        value={studentCountValue}
                        min={1}
                        max={INPUT_LIMITS.school.classStudentCount}
                        onChange={(e) => setStudentCountValue(e.target.value)}
                        onKeyDown={submitOnEnter}
                        placeholder="เช่น 30"
                        className="w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl focus:border-[var(--brand-primary)] outline-none bg-white text-sm text-gray-900 placeholder:text-gray-400 transition-colors"
                    />
                </div>
                <button
                    type="button"
                    onClick={() => void handleAdd()}
                    disabled={isBlocked}
                    className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-[var(--brand-on-primary)] rounded-xl text-sm font-semibold transition-colors shadow-sm cursor-pointer whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-70"
                >
                    {isAdding ? (
                        <Loader2
                            className="w-4 h-4 animate-spin"
                            aria-hidden="true"
                        />
                    ) : (
                        <Plus className="w-4 h-4" aria-hidden="true" />
                    )}
                    {isAdding ? "กำลังเพิ่ม…" : "เพิ่ม"}
                </button>
            </div>
            {hint && (
                <p
                    id="single-class-name-hint"
                    className={`mt-2 text-xs ${hint.className}`}
                >
                    {hint.text}
                </p>
            )}
            {error && (
                <p role="alert" className="mt-2 text-xs text-red-600">
                    {error}
                </p>
            )}
        </div>
    );
}
