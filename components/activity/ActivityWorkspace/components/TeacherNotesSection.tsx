"use client";

import { ButtonSpinner } from "@/components/ui/Button";
import { useState, type Ref } from "react";
import { FileText, Save, Pencil, X } from "lucide-react";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import { EditConflictNotice } from "@/components/activity/EditConflictNotice";
import type { TeacherNotesDraft } from "../useTeacherNotesDraft";
import {
    getAssessmentColors,
    getUploadColors,
    type WorksheetRiskLevel,
} from "../constants";

interface TeacherNotesSectionProps {
    draft: TeacherNotesDraft;
    savedNotes?: string | null;
    riskLevel: WorksheetRiskLevel;
    /** Activity completion is running; edits made now would be lost. */
    isLocked?: boolean;
    conflictNoticeRef?: Ref<HTMLDivElement>;
}

/**
 * Teacher notes section — view/edit toggle
 * View mode: shows saved notes read-only + edit button
 * Edit mode: textarea + save/cancel buttons
 */
export function TeacherNotesSection({
    draft,
    savedNotes,
    riskLevel,
    isLocked = false,
    conflictNoticeRef,
}: TeacherNotesSectionProps) {
    const { value: notes, isDirty, isSaving, conflict } = draft;
    const [isEditing, setIsEditing] = useState(
        !savedNotes || isDirty || conflict !== null,
    );
    const [prevSavedNotes, setPrevSavedNotes] = useState(savedNotes);
    const colors = getUploadColors(riskLevel);
    const assessmentColors = getAssessmentColors(riskLevel);

    // Switch to view mode when savedNotes update (after save + refresh).
    // Unsaved text stays on screen even if someone else's notes arrive.
    if (savedNotes !== prevSavedNotes) {
        setPrevSavedNotes(savedNotes);
        if (savedNotes && !isDirty) {
            setIsEditing(false);
        }
    }

    const handleEdit = () => {
        draft.discard();
        setIsEditing(true);
    };

    const handleCancel = () => {
        draft.discard();
        setIsEditing(!draft.savedNotes);
    };

    const handleSave = () => {
        void draft.save();
    };

    return (
        <div className="flex h-full flex-col rounded-2xl border border-subtle/80 bg-surface/90 p-3 sm:p-6 shadow-sm">
            <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-heading">
                <FileText className="w-6 h-6 text-body" />
                บันทึกของครู
            </h3>

            {isEditing ? (
                /* ── Edit Mode ── */
                <>
                    <p className="mb-3 text-sm font-medium text-muted-on-tint">
                        บันทึกข้อสังเกต ความคืบหน้า
                        หรือข้อมูลเพิ่มเติมเกี่ยวกับกิจกรรมนี้
                    </p>
                    <textarea
                        aria-label="บันทึกของครู"
                        disabled={isSaving || isLocked}
                        value={notes}
                        maxLength={INPUT_LIMITS.activity.teacherNotes}
                        onChange={(e) => draft.change(e.target.value)}
                        placeholder="พิมพ์บันทึกของคุณที่นี่..."
                        className={`w-full flex-1 resize-none rounded-xl border bg-surface p-4 transition-base placeholder:text-gray-300 focus:outline-none focus:ring-4 ${assessmentColors.border} ${assessmentColors.borderFocus} ${assessmentColors.ringFocus}`}
                        rows={5}
                    />
                    {conflict && (
                        <EditConflictNotice
                            ref={conflictNoticeRef}
                            onKeepDraft={draft.keepDraft}
                            onUseLatest={draft.acceptLatest}
                        >
                            <p className="font-bold">บันทึกล่าสุดในระบบ</p>
                            <p className="whitespace-pre-wrap">
                                {conflict.teacherNotes ?? "บันทึกเดิมถูกล้างแล้ว"}
                            </p>
                        </EditConflictNotice>
                    )}
                    <div className="mt-4 flex flex-wrap gap-3">
                        <button
                            onClick={handleSave}
                            disabled={
                                isSaving ||
                                isLocked ||
                                conflict !== null ||
                                !notes.trim()
                            }
                            aria-busy={isSaving}
                            className="ui-button ui-button--primary flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 font-bold transition-colors sm:px-6"
                        >
                            {isSaving ? (
                                <>
                                    <ButtonSpinner className="size-5" />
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
                                disabled={isSaving || isLocked}
                                className="ui-button ui-button--secondary flex items-center gap-2 rounded-xl border-2 px-5 py-3 font-bold transition-colors"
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
                    <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-subtle bg-surface p-5 md:max-h-64">
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-body [overflow-wrap:anywhere]">
                            {draft.savedNotes}
                        </p>
                    </div>
                    <button
                        onClick={handleEdit}
                        disabled={isLocked}
                        className={`mt-4 flex items-center justify-center gap-2 rounded-xl border bg-surface px-4 py-3 sm:px-6 font-bold ${colors.completeText} shadow-sm transition-base hover:-translate-y-0.5 hover:shadow-md ${colors.border} ${colors.bgLight}`}
                    >
                        <Pencil className="w-5 h-5" />
                        แก้ไขบันทึก
                    </button>
                </>
            )}
        </div>
    );
}
