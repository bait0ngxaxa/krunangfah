"use client";

import { useState } from "react";
import { Loader2, FileText, Save, Pencil, X } from "lucide-react";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import {
    getAssessmentColors,
    getUploadColors,
    type WorksheetRiskLevel,
} from "../constants";

interface TeacherNotesSectionProps {
    notes: string;
    onNotesChange: (notes: string) => void;
    onSave: () => void;
    isSaving: boolean;
    savedNotes?: string | null;
    riskLevel: WorksheetRiskLevel;
}

/**
 * Teacher notes section — view/edit toggle
 * View mode: shows saved notes read-only + edit button
 * Edit mode: textarea + save/cancel buttons
 */
export function TeacherNotesSection({
    notes,
    onNotesChange,
    onSave,
    isSaving,
    savedNotes,
    riskLevel,
}: TeacherNotesSectionProps) {
    const [isEditing, setIsEditing] = useState(!savedNotes);
    const [prevSavedNotes, setPrevSavedNotes] = useState(savedNotes);
    const colors = getUploadColors(riskLevel);
    const assessmentColors = getAssessmentColors(riskLevel);

    // Switch to view mode when savedNotes update (after save + refresh)
    if (savedNotes !== prevSavedNotes) {
        setPrevSavedNotes(savedNotes);
        if (savedNotes) {
            setIsEditing(false);
        }
    }

    const handleEdit = () => {
        onNotesChange(savedNotes || "");
        setIsEditing(true);
    };

    const handleCancel = () => {
        onNotesChange(savedNotes || "");
        setIsEditing(false);
    };

    const handleSave = () => {
        onSave();
    };

    return (
        <div className="flex h-full flex-col rounded-2xl border border-gray-200/80 bg-white/90 p-3 sm:p-6 shadow-sm">
            <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-gray-800">
                <FileText className="w-6 h-6 text-gray-600" />
                บันทึกของครู
            </h3>

            {isEditing ? (
                /* ── Edit Mode ── */
                <>
                    <p className="mb-3 text-sm font-medium text-gray-500">
                        บันทึกข้อสังเกต ความคืบหน้า
                        หรือข้อมูลเพิ่มเติมเกี่ยวกับกิจกรรมนี้
                    </p>
                    <textarea
                        aria-label="บันทึกของครู"
                        disabled={isSaving}
                        value={notes}
                        maxLength={INPUT_LIMITS.activity.teacherNotes}
                        onChange={(e) => onNotesChange(e.target.value)}
                        placeholder="พิมพ์บันทึกของคุณที่นี่..."
                        className={`w-full flex-1 resize-none rounded-xl border bg-white p-4 transition-base placeholder:text-gray-300 focus:outline-none focus:ring-4 ${assessmentColors.border} ${assessmentColors.borderFocus} ${assessmentColors.ringFocus}`}
                        rows={5}
                    />
                    <div className="mt-4 flex flex-wrap gap-3">
                        <button
                            onClick={handleSave}
                            disabled={isSaving || !notes.trim()}
                            className={`flex flex-1 items-center justify-center gap-2 rounded-xl ${colors.button} px-4 py-3 sm:px-6 font-bold text-white shadow-sm transition-base hover:-translate-y-0.5 ${colors.buttonHover} hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50`}
                        >
                            {isSaving ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    กำลังบันทึก...
                                </>
                            ) : (
                                <>
                                    <Save className="w-5 h-5" />
                                    <span>บันทึก</span>
                                </>
                            )}
                        </button>
                        {savedNotes && (
                            <button
                                onClick={handleCancel}
                                disabled={isSaving}
                                className="px-5 py-3 bg-white text-gray-500 border-2 border-gray-200 rounded-xl font-bold hover:bg-gray-50 hover:border-gray-300 transition-base flex items-center gap-2 disabled:opacity-50"
                            >
                                <X className="w-5 h-5" />
                                ยกเลิก
                            </button>
                        )}
                    </div>
                </>
            ) : (
                /* ── View Mode ── */
                <>
                    <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-gray-200 bg-white p-5 md:max-h-64">
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-700 [overflow-wrap:anywhere]">
                            {savedNotes}
                        </p>
                    </div>
                    <button
                        onClick={handleEdit}
                        className={`mt-4 flex items-center justify-center gap-2 rounded-xl border bg-white px-4 py-3 sm:px-6 font-bold ${colors.completeText} shadow-sm transition-base hover:-translate-y-0.5 hover:shadow-md ${colors.border} ${colors.bgLight}`}
                    >
                        <Pencil className="w-5 h-5" />
                        แก้ไขบันทึก
                    </button>
                </>
            )}
        </div>
    );
}
