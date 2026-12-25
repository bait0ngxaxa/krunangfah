"use client";

import { useRef, useState, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { Camera, X, ImageIcon } from "lucide-react";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { compressImage } from "@/lib/utils/image-compression";
import {
    IMAGE_FILE_INPUT_ACCEPT,
    MAX_IMAGE_UPLOAD_INPUT_SIZE,
    MAX_IMAGE_UPLOAD_INPUT_SIZE_MB,
} from "@/lib/constants/image-upload";
import {
    UPLOAD_ACTION_TIMEOUT_MS,
    withTimeout,
} from "@/lib/utils/with-timeout";
import { retryUpload } from "@/lib/utils/upload-retry";
import {
    uploadHomeVisitPhoto,
    deleteHomeVisitPhoto,
} from "@/lib/actions/home-visit-photo.actions";
import type { HomeVisitPhotoData } from "@/lib/actions/home-visit.actions";
import { HomeVisitPhotoViewer } from "./HomeVisitPhotoViewer";
import { toast } from "sonner";
import { Button, ButtonSpinner } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

interface HomeVisitPhotoUploaderProps {
    homeVisitId: string;
    photos: HomeVisitPhotoData[];
    onPhotosChange: (photos: HomeVisitPhotoData[]) => void;
    readOnly?: boolean;
    onPendingChange?: (isPending: boolean) => void;
}

const MAX_PHOTOS = 5;

interface PendingHomeVisitPhotoUpload {
    file: File;
    requestId: string;
}

export function HomeVisitPhotoUploader({
    homeVisitId,
    photos,
    onPhotosChange,
    readOnly = false,
    onPendingChange,
}: HomeVisitPhotoUploaderProps): ReactElement {
    const router = useRouter();
    const mutationLock = useRef(false);
    const [uploadFeedback, setUploadFeedback] = useState<{ message: string; error: boolean } | null>(null);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const [uploading, setUploading] = useState(false);
    const [pendingUpload, setPendingUpload] =
        useState<PendingHomeVisitPhotoUpload | null>(null);
    const [viewerIndex, setViewerIndex] = useState<number | null>(null);
    const [deleteDialogPhotoId, setDeleteDialogPhotoId] = useState<string | null>(
        null,
    );
    const [deletingPhoto, setDeletingPhoto] = useState(false);
    const isNewUploadPending = uploading && !pendingUpload;
    const fileInputRef = useRef<HTMLInputElement>(null);

    const setMutationPending = (pending: boolean): void => {
        mutationLock.current = pending;
        onPendingChange?.(pending);
    };

    const reportUploadError = (message: string): void => {
        setUploadFeedback({ message, error: true });
        toast.error(message);
    };

    const uploadPhoto = async (
        file: File,
        requestId = crypto.randomUUID(),
    ): Promise<void> => {
        if (mutationLock.current || readOnly || photos.length >= MAX_PHOTOS) {
            return;
        }

        if (file.size > MAX_IMAGE_UPLOAD_INPUT_SIZE) {
            reportUploadError(
                `ไฟล์ต้นฉบับใหญ่เกินไป (สูงสุด ${MAX_IMAGE_UPLOAD_INPUT_SIZE_MB}MB)`,
            );
            return;
        }

        setMutationPending(true);
        setUploadFeedback(null);
        setUploading(true);
        try {
            // Compress before upload to cap payload size and improve UX.
            const compressed = await compressImage(file);
            if (!fileInputRef.current?.isConnected) return;

            const formData = new FormData();
            formData.append("file", compressed);
            formData.append("uploadRequestId", requestId);

            const result = await retryUpload(
                () =>
                    withTimeout(
                        uploadHomeVisitPhoto(homeVisitId, formData),
                        UPLOAD_ACTION_TIMEOUT_MS,
                        "กำลังตรวจสอบสถานะการอัปโหลด",
                    ),
                ({ attempt, maxAttempts }) => {
                    const message = `กำลังลองอัปโหลดอีกครั้ง (${attempt}/${maxAttempts})`;
                    setUploadFeedback({ message, error: false });
                    toast.info(message);
                },
            );

            if (!fileInputRef.current?.isConnected) return;
            if (result.success && result.photo) {
                setPendingUpload(null);
                if (!photos.some((photo) => photo.id === result.photo?.id)) {
                    onPhotosChange([
                        ...photos,
                        {
                            id: result.photo.id,
                            fileName: result.photo.fileName,
                            fileUrl: result.photo.fileUrl,
                            fileType: compressed.type,
                            fileSize: compressed.size,
                        },
                    ]);
                }
                setUploadFeedback({ message: "อัปโหลดรูปภาพสำเร็จ", error: false });
                toast.success("อัปโหลดรูปภาพสำเร็จ");
            } else {
                setPendingUpload(
                    result.retryable ? { file, requestId } : null,
                );
                reportUploadError(result.message);
                if (result.refreshRequired) router.refresh();
            }
        } catch {
            // The response was lost, so the photo may already be saved.
            if (!fileInputRef.current?.isConnected) return;
            setPendingUpload({ file, requestId });
            reportUploadError(ERROR_MESSAGES.upload.unconfirmed);
        } finally {
            setUploading(false);
            setMutationPending(false);
        }
    };

    const handleFileSelect = async (
        e: React.ChangeEvent<HTMLInputElement>,
    ): Promise<void> => {
        const file = e.target.files?.[0];
        if (!file || mutationLock.current || readOnly || photos.length >= MAX_PHOTOS) return;

        // Reset value so selecting the same file triggers onChange again.
        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
        setPendingUpload(null);
        await uploadPhoto(file);
    };

    const handleRetryUpload = async (): Promise<void> => {
        if (!pendingUpload || uploading) {
            return;
        }

        await uploadPhoto(pendingUpload.file, pendingUpload.requestId);
    };

    const handleDeleteConfirm = async (): Promise<void> => {
        if (!deleteDialogPhotoId || mutationLock.current || readOnly) {
            return;
        }

        setMutationPending(true);
        setDeleteError(null);
        setDeletingPhoto(true);
        try {
            const result = await deleteHomeVisitPhoto(deleteDialogPhotoId);
            if (!fileInputRef.current?.isConnected) return;
            if (result.success) {
                onPhotosChange(photos.filter((p) => p.id !== deleteDialogPhotoId));
                toast.success("ลบรูปภาพสำเร็จ");
                setDeleteDialogPhotoId(null);
            } else {
                setDeleteError(result.message);
                toast.error(result.message);
            }
        } catch {
            setDeleteError("เกิดข้อผิดพลาดในการลบรูปภาพ");
            toast.error("เกิดข้อผิดพลาดในการลบรูปภาพ");
        } finally {
            setDeletingPhoto(false);
            setMutationPending(false);
        }
    };

    return (
        <div>
            <p className="block text-sm font-bold text-body mb-2">
                รูปภาพ ({photos.length}/{MAX_PHOTOS})
            </p>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                {photos.map((photo, index) => (
                    <div
                        key={photo.id}
                        className="relative aspect-square rounded-xl border-2 border-emerald-200 group"
                    >
                        <button
                            type="button"
                            className="block h-full w-full overflow-hidden rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                            onClick={(event) => {
                                event.currentTarget.focus();
                                setViewerIndex(index);
                            }}
                        >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={photo.fileUrl}
                                alt={photo.fileName}
                                className="w-full h-full object-cover"
                            />
                        </button>
                        {!readOnly && (
                            <Button
                                type="button"
                                disabled={uploading || deletingPhoto}
                                onClick={(event) => {
                                    if (mutationLock.current) return;
                                    event.currentTarget.focus();
                                    setDeleteError(null);
                                    setDeleteDialogPhotoId(photo.id);
                                }}
                                aria-label="ลบรูปภาพ"
                                variant="danger"
                                size="sm"
                                className="absolute top-1 right-1 h-11 w-11 p-0 rounded-full lg:h-6 lg:w-6 lg:opacity-0 lg:focus-visible:opacity-100 lg:group-hover:opacity-100 transition-opacity shadow-md"
                            >
                                <X className="w-3.5 h-3.5" />
                            </Button>
                        )}
                    </div>
                ))}

                {!readOnly && photos.length < MAX_PHOTOS && (
                    <Button
                        type="button"
                        onClick={() => {
                            if (!mutationLock.current) fileInputRef.current?.click();
                        }}
                        disabled={uploading || deletingPhoto}
                        aria-busy={isNewUploadPending}
                        variant="secondary"
                        size="md"
                        className="aspect-square h-auto min-w-0 border-2 border-dashed flex flex-col gap-1 max-sm:px-1 max-sm:py-1"
                    >
                        {isNewUploadPending ? (
                            <ButtonSpinner className="size-6" />
                        ) : (
                            <Camera className="size-6 shrink-0" aria-hidden="true" />
                        )}
                        <span className="min-w-0 text-center text-xs leading-tight font-medium wrap-anywhere">
                            {isNewUploadPending ? "กำลังอัปโหลด…" : "เพิ่มรูป"}
                        </span>
                    </Button>
                )}

                {photos.length === 0 && readOnly && (
                    <div className="col-span-full flex flex-col items-center justify-center py-6 text-muted-on-tint">
                        <ImageIcon className="w-8 h-8 mb-1" />
                        <span className="text-sm">ไม่มีรูปภาพ</span>
                    </div>
                )}
            </div>

            {uploading && !uploadFeedback && <p role="status" className="mt-3 text-sm">กำลังอัปโหลดรูปภาพ</p>}
            {uploadFeedback && (
                <p role={uploadFeedback.error ? "alert" : "status"} className={`mt-3 text-sm wrap-anywhere ${uploadFeedback.error ? "text-red-700" : "text-emerald-800"}`}>
                    {uploadFeedback.message}
                </p>
            )}

            {pendingUpload && (
                <Button
                    type="button"
                    onClick={handleRetryUpload}
                    disabled={uploading || deletingPhoto}
                    aria-busy={uploading}
                    variant="secondary"
                    size="sm"
                    className="mt-3"
                >
                    {uploading && <ButtonSpinner />}
                    {uploading ? "กำลังอัปโหลดรูปภาพ…" : "ลองอัปโหลดรูปเดิมอีกครั้ง"}
                </Button>
            )}

            <input
                ref={fileInputRef}
                type="file"
                accept={IMAGE_FILE_INPUT_ACCEPT}
                onChange={handleFileSelect}
                className="hidden"
            />

            {viewerIndex !== null && (
                <HomeVisitPhotoViewer
                    photos={photos}
                    initialIndex={viewerIndex}
                    onClose={() => setViewerIndex(null)}
                />
            )}

            <ConfirmDialog
                care
                isOpen={deleteDialogPhotoId !== null}
                title="ยืนยันการลบรูปภาพ"
                message="ต้องการลบรูปภาพนี้หรือไม่?"
                confirmLabel="ลบรูปภาพ"
                cancelLabel="ยกเลิก"
                isLoading={deletingPhoto}
                error={deleteError}
                onCancel={() => {
                    if (!mutationLock.current) {
                        setDeleteDialogPhotoId(null);
                    }
                }}
                onConfirm={handleDeleteConfirm}
            />
        </div>
    );
}
