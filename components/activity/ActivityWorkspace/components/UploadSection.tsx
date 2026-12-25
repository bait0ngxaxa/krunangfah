import { ButtonSpinner } from "@/components/ui/Button";
import {
    Upload,
    CheckCircle2,
    Eye,
    FileText,
    X,
    ArrowRight,
} from "lucide-react";
import { useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { getUploadColors, getWorksheetNames } from "../constants";
import type { ActivityProgressData, PreviewFile } from "../types";

interface UploadSectionProps {
    currentProgress: ActivityProgressData;
    currentActivityNumber: number;
    riskLevel: "orange" | "yellow" | "green";
    uploading: string | null;
    canRetryUpload: boolean;
    confirmingComplete: boolean;
    savingNotes?: boolean;
    onFileSelect: (progressId: string) => void;
    onRetryUpload: () => Promise<void>;
    onRemove: (uploadId: string) => Promise<string | null>;
    onConfirmComplete: () => Promise<void>;
    onPreview: (file: PreviewFile) => void;
}

/**
 * Upload section for worksheet submissions
 * Handles upload, preview, delete, and confirm completion — all in one view
 */
export function UploadSection({
    currentProgress,
    currentActivityNumber,
    riskLevel,
    uploading,
    canRetryUpload,
    confirmingComplete,
    savingNotes = false,
    onFileSelect,
    onRetryUpload,
    onRemove,
    onConfirmComplete,
    onPreview,
}: UploadSectionProps) {
    const [deleteDialogUploadId, setDeleteDialogUploadId] = useState<
        string | null
    >(null);
    const removeLock = useRef(false);
    const [removeError, setRemoveError] = useState<string | null>(null);
    const [removing, setRemoving] = useState(false);

    const requiredCount = currentActivityNumber === 5 ? 1 : 2;
    const uploadedCount = currentProgress.worksheetUploads.length;
    const remaining = requiredCount - uploadedCount;
    const allUploaded = remaining <= 0;
    const uploadColors = getUploadColors(riskLevel);

    // Find the next available worksheet slot
    const existingNumbers = new Set(
        currentProgress.worksheetUploads.map((u) => u.worksheetNumber),
    );
    let nextSlot = 1;
    while (existingNumbers.has(nextSlot)) {
        nextSlot++;
    }

    // Get worksheet name for the next slot
    const worksheetNames = getWorksheetNames(currentActivityNumber);
    const nextWorksheetName = worksheetNames[nextSlot - 1];

    const handleDeleteConfirm = async (): Promise<void> => {
        if (!deleteDialogUploadId || removeLock.current || uploading || confirmingComplete) {
            return;
        }

        removeLock.current = true;
        setRemoveError(null);
        setRemoving(true);
        try {
            const message = await onRemove(deleteDialogUploadId);
            if (message) setRemoveError(message);
            else setDeleteDialogUploadId(null);
        } finally {
            removeLock.current = false;
            setRemoving(false);
        }
    };

    return (
        <>
            <div
                className={`h-full min-w-0 flex flex-col rounded-2xl border ${uploadColors.border} ${uploadColors.bgLight} p-3 sm:p-5 shadow-sm transition-shadow hover:shadow-md`}
            >
                <div className="flex items-center justify-between mb-4">
                    <h3
                        className={`text-base font-bold ${uploadColors.textDark} flex items-center gap-2`}
                    >
                        <div className="p-1.5 bg-surface rounded-lg shadow-sm">
                            <Upload className="w-4 h-4" />
                        </div>
                        อัปโหลดใบงาน
                    </h3>
                    <span
                        className={`px-4 py-1.5 rounded-full text-sm font-bold shadow-sm ${
                            allUploaded
                                ? `${uploadColors.completeBg} text-white`
                                : "border border-amber-200 bg-amber-100 text-amber-700"
                        }`}
                    >
                        {uploadedCount}/{requiredCount} ไฟล์
                    </span>
                </div>

                {/* Uploaded files with preview + delete */}
                {currentProgress.worksheetUploads.length > 0 && (
                    <div className="mb-4 space-y-2">
                        {currentProgress.worksheetUploads.map((upload) => (
                            <div
                                key={upload.id}
                                className={`flex max-sm:flex-wrap items-center justify-between gap-2 bg-surface p-3 rounded-xl border-2 ${uploadColors.itemBorder} hover:shadow-md transition-base group`}
                            >
                                <div className="flex items-center gap-3 overflow-hidden">
                                    <FileText className="w-6 h-6 text-muted-on-tint" />
                                    <span className="text-body font-bold wrap-anywhere sm:truncate group-hover:text-heading transition-colors">
                                        {upload.fileName}
                                    </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        onClick={(event) => {
                                            event.currentTarget.focus();
                                            onPreview({
                                                url: upload.fileUrl,
                                                name: upload.fileName,
                                            });
                                        }}
                                        className={`inline-flex min-h-11 lg:min-h-0 items-center gap-2 px-4 py-2 ${uploadColors.button} text-white rounded-lg text-xs font-bold ${uploadColors.buttonHover} transition-base shadow-sm hover:shadow-md`}
                                    >
                                        <Eye className="w-4 h-4" />
                                        พรีวิว
                                    </button>
                                    <button
                                        disabled={Boolean(uploading) || confirmingComplete}
                                        onClick={(event) => {
                                            event.currentTarget.focus();
                                            setRemoveError(null);
                                            setDeleteDialogUploadId(upload.id);
                                        }}
                                        className="inline-flex h-11 w-11 lg:h-8 lg:w-8 items-center justify-center rounded-lg bg-red-100 text-red-500 transition-base hover:bg-red-200 hover:text-red-600"
                                        title="ลบไฟล์"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {!allUploaded ? (
                    <>
                        <p
                            className={`${uploadColors.completeText} text-sm mb-4 font-medium flex items-center gap-2`}
                        >
                            <FileText className="w-4 h-4 animate-pulse" />
                            ต้องอัปโหลดอีก{" "}
                            <span className="font-bold">{remaining}</span> ไฟล์
                            เพื่อเสร็จสิ้นกิจกรรมนี้
                        </p>
                        <button
                            onClick={() => onFileSelect(currentProgress.id)}
                            disabled={uploading === currentProgress.id}
                            aria-busy={uploading === currentProgress.id && !canRetryUpload}
                            className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition-colors ${uploadColors.button} ${uploadColors.buttonHover} cursor-pointer text-on-action disabled:cursor-wait`}
                        >
                            {uploading === currentProgress.id && !canRetryUpload ? (
                                <>
                                    <ButtonSpinner className="size-5" />
                                    <span>กำลังอัปโหลด…</span>
                                </>
                            ) : (
                                <>
                                    <Upload className="w-5 h-5" />
                                    <div className="text-center">
                                        <div className="text-sm">
                                            อัปโหลดใบงานที่ {nextSlot}
                                        </div>
                                        {nextWorksheetName && (
                                            <div className="text-xs opacity-90 font-normal">
                                                ({nextWorksheetName})
                                            </div>
                                        )}
                                    </div>
                                </>
                            )}
                        </button>
                        {canRetryUpload && (
                            <button
                                onClick={onRetryUpload}
                                disabled={uploading === currentProgress.id}
                                aria-busy={uploading === currentProgress.id}
                                className="ui-button ui-button--secondary mt-2 min-h-11 lg:min-h-0 w-full rounded-xl border py-2 text-sm font-bold transition-colors"
                            >
                                {uploading === currentProgress.id && <ButtonSpinner />}
                                {uploading === currentProgress.id ? "กำลังอัปโหลด…" : "ลองอัปโหลดไฟล์เดิมอีกครั้ง"}
                            </button>
                        )}
                    </>
                ) : (
                    /* All files uploaded — show confirm button */
                    <div className="flex flex-col items-center gap-4 mt-auto">
                        <div
                            className={`flex items-center gap-2 ${uploadColors.completeText} font-bold`}
                        >
                            <CheckCircle2 className="w-5 h-5" />
                            อัปโหลดใบงานครบแล้ว!
                        </div>
                        <p className="text-muted-on-tint text-sm text-center">
                            ตรวจสอบไฟล์ แล้วกดยืนยันเพื่อจบกิจกรรม
                        </p>
                        <button
                            onClick={onConfirmComplete}
                            disabled={confirmingComplete || savingNotes || Boolean(uploading)}
                            aria-busy={confirmingComplete}
                            className="ui-button ui-button--primary flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-lg font-bold transition-colors"
                        >
                            {confirmingComplete ? (
                                <><ButtonSpinner className="size-5" /> กำลังบันทึก…</>
                            ) : (
                                <>ยืนยันจบกิจกรรม <ArrowRight className="w-5 h-5" /></>
                            )}
                        </button>
                    </div>
                )}
            </div>

            <ConfirmDialog
                care
                isOpen={deleteDialogUploadId !== null}
                title="ยืนยันการลบไฟล์"
                message="ต้องการลบไฟล์นี้เพื่ออัปโหลดใหม่หรือไม่?"
                confirmLabel="ลบไฟล์"
                cancelLabel="ยกเลิก"
                isLoading={removing}
                error={removeError}
                onCancel={() => {
                    if (!removeLock.current) {
                        setDeleteDialogUploadId(null);
                    }
                }}
                onConfirm={handleDeleteConfirm}
            />
        </>
    );
}
