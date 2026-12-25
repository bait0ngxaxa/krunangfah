"use client";

import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { useActivityWorkspace } from "./useActivityWorkspace";
import {
    PreviewModal,
    WorkspaceHeader,
    ActionButtons,
    WorksheetGallery,
    UploadSection,
    TeacherNotesSection,
    ProgressIndicator,
    ScheduleDateSection,
    UnsavedNotesDialog,
} from "./components";
import { getDownloadUrls } from "./constants";
import type { ActivityWorkspaceProps } from "./types";
import { studentHelpConversationRoute } from "@/lib/constants/student-routes";

/**
 * ActivityWorkspace component - main workspace for student activities
 * Refactored to follow separation of concerns and modular design
 */
export function ActivityWorkspace({
    studentId,
    studentName,
    riskLevel,
    activityProgress,
    phqResultId,
    returnContext,
}: ActivityWorkspaceProps) {
    const {
        uploading,
        canRetryUpload,
        previewFile,
        setPreviewFile,
        completion,
        config,
        activityNumbers,
        activities,
        currentProgress,
        currentActivityNumber,
        currentActivity,
        handleFileSelect,
        handleRetryUpload,
        handleDeleteUpload,
    } = useActivityWorkspace({
        studentId,
        riskLevel,
        activityProgress,
        phqResultId,
        returnContext,
    });

    // Get download URLs for current activity
    const downloadUrls = currentActivityNumber
        ? getDownloadUrls(currentActivityNumber)
        : [];

    if (!currentActivity) {
        return null;
    }

    return (
        <>
            {/* Preview Modal */}
            <PreviewModal
                file={previewFile}
                onClose={() => setPreviewFile(null)}
            />
            {completion.isDecisionOpen && (
                <UnsavedNotesDialog
                    canSave={completion.notes.value.trim() !== ""}
                    onReturn={completion.returnToEdit}
                    onDiscard={completion.discardAndComplete}
                    onSave={completion.saveAndComplete}
                />
            )}

            <div className="relative min-h-screen overflow-hidden bg-canvas px-3 py-4 sm:px-4 sm:py-8">
                <div className="max-w-4xl mx-auto relative z-10">
                    <WorkspaceHeader
                        studentId={studentId}
                        studentName={studentName}
                        returnContext={returnContext}
                        activityTitle={currentActivity.title}
                        config={config}
                    />

                    <div className="relative overflow-hidden rounded-3xl border border-subtle/80 bg-linear-to-br from-surface via-canvas/70 to-selection/40 p-3 sm:p-6 shadow-content md:p-8">
                        <div className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full bg-emerald-200/35 glow-blob-k138" />
                        <div className="pointer-events-none absolute -bottom-24 -left-16 h-52 w-52 rounded-full bg-cyan-200/25 glow-blob-k162" />
                        {/* Action Buttons */}
                        <ActionButtons
                            studentId={studentId}
                            config={config}
                            activityNumber={currentActivityNumber}
                            downloadUrls={downloadUrls}
                            phqResultId={phqResultId}
                            returnContext={returnContext}
                        />

                        {/* Worksheets */}
                        <WorksheetGallery
                            activityTitle={currentActivity.title}
                            worksheets={currentActivity.worksheets}
                        />

                        {/* Progress Indicator */}
                        <ProgressIndicator
                            activities={activities}
                            activityProgress={activityProgress}
                            activityNumbers={activityNumbers}
                            currentActivityNumber={currentActivityNumber}
                            riskLevel={riskLevel}
                        />

                        {/* Schedule Date Picker */}
                        {currentProgress && (
                            <ScheduleDateSection
                                activityProgressId={currentProgress.id}
                                currentDate={currentProgress.scheduledDate}
                                status={currentProgress.status}
                            />
                        )}

                        {/* Upload & Teacher Notes — side by side */}
                        {currentProgress ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
                                {/* Upload Section — preview, delete, confirm all in one */}
                                <div className="order-2 md:order-1">
                                    <UploadSection
                                        currentProgress={currentProgress}
                                        currentActivityNumber={
                                            currentActivityNumber
                                        }
                                        riskLevel={riskLevel}
                                        uploading={uploading}
                                        canRetryUpload={canRetryUpload}
                                        confirmingComplete={
                                            completion.isConfirming
                                        }
                                        savingNotes={completion.notes.isSaving}
                                        onFileSelect={handleFileSelect}
                                        onRetryUpload={handleRetryUpload}
                                        onRemove={handleDeleteUpload}
                                        onConfirmComplete={
                                            completion.requestComplete
                                        }
                                        onPreview={setPreviewFile}
                                    />
                                </div>

                                {/* Teacher Notes */}
                                <div className="order-1 md:order-2">
                                    <TeacherNotesSection
                                        key={currentProgress.id}
                                        draft={completion.notes}
                                        isLocked={completion.isConfirming}
                                        conflictNoticeRef={
                                            completion.conflictNoticeRef
                                        }
                                        savedNotes={
                                            currentProgress?.teacherNotes
                                        }
                                        riskLevel={riskLevel}
                                    />
                                </div>
                            </div>
                        ) : null}

                        {/* Conversation Button */}
                        <div className="mt-8 border-t border-subtle/80 pt-6">
                            <Link
                                href={studentHelpConversationRoute(
                                    studentId,
                                    phqResultId,
                                    returnContext,
                                )}
                                className={`group flex w-full items-center justify-center gap-2 rounded-2xl bg-linear-to-r py-4 text-center text-lg font-bold text-white shadow-md transition-base hover:-translate-y-0.5 hover:shadow-lg ${config.gradient}`}
                            >
                                <MessageCircle
                                    className="w-6 h-6 group-hover:scale-110 transition-transform"
                                    aria-hidden="true"
                                />
                                หลักการพูดคุย
                            </Link>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
}
