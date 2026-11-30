"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
import {
    Calendar,
    User,
    Trash2,
    CalendarClock,
    ImageIcon,
    Camera,
} from "lucide-react";
import type { HomeVisitData, HomeVisitPhotoData } from "@/lib/actions/home-visit.actions";
import { deleteHomeVisit } from "@/lib/actions/home-visit.actions";
import { HomeVisitPhotoViewer } from "./HomeVisitPhotoViewer";
import { HomeVisitPhotoUploader } from "./HomeVisitPhotoUploader";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

interface HomeVisitCardProps {
    visit: HomeVisitData;
    readOnly?: boolean;
    onDeleted: () => void;
}

function formatDate(date: Date): string {
    return new Date(date).toLocaleDateString("th-TH", {
        year: "numeric",
        month: "long",
        day: "numeric",
    });
}

export function HomeVisitCard({
    visit,
    readOnly = false,
    onDeleted,
}: HomeVisitCardProps) {
    const deleteLock = useRef(false);
    const photoPending = useRef(false);
    const [photosPending, setPhotosPending] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [photos, setPhotos] = useOptimistic(
        visit.photos,
        (_, nextPhotos: HomeVisitPhotoData[]) => nextPhotos,
    );
    const [, startTransition] = useTransition();
    const [viewerIndex, setViewerIndex] = useState<number | null>(null);
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
    const [isPhotoEditorOpen, setIsPhotoEditorOpen] = useState(false);

    const handleDeleteConfirm = async (): Promise<void> => {
        if (deleteLock.current || photoPending.current || readOnly) return;
        deleteLock.current = true;
        setDeleteError(null);
        setDeleting(true);
        try {
            const result = await deleteHomeVisit(visit.id);
            if (result.success) {
                toast.success("ลบบันทึกการเยี่ยมบ้านสำเร็จ");
                setIsDeleteDialogOpen(false);
                onDeleted();
                return;
            }
            setDeleteError(result.message || "เกิดข้อผิดพลาด");
            toast.error(result.message || "เกิดข้อผิดพลาด");
        } catch {
            setDeleteError("เกิดข้อผิดพลาด");
            toast.error("เกิดข้อผิดพลาด");
        } finally {
            deleteLock.current = false;
            setDeleting(false);
        }
    };
    const handlePhotosChange = (nextPhotos: HomeVisitPhotoData[]): void => {
        startTransition(() => {
            setPhotos(nextPhotos);
        });
    };

    return (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm transition-base hover:shadow-md">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-slate-50/90 px-3 py-3 lg:px-5">
                <div className="flex items-center gap-3">
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-700">
                        ครั้งที่ {visit.visitNumber}
                    </span>
                    <span className="text-sm text-gray-600 font-medium flex items-center gap-2">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-500 shadow-sm">
                            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                        {formatDate(visit.visitDate)}
                    </span>
                </div>

                {!readOnly && (
                    <div className="flex items-center gap-2">
                        <Button
                            disabled={photosPending}
                            onClick={() => {
                                if (!photoPending.current) setIsPhotoEditorOpen((current) => !current);
                            }}
                            variant="secondary"
                            size="sm"
                            className="min-h-11 lg:min-h-0 lg:h-8 px-3"
                            title="เพิ่ม/จัดการรูปภาพ"
                        >
                            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                            {isPhotoEditorOpen ? "ปิดรูปภาพ" : "เพิ่มรูปภาพ"}
                        </Button>
                        <Button
                            onClick={(event) => {
                                if (photoPending.current || deleteLock.current) return;
                                event.currentTarget.focus();
                                setDeleteError(null);
                                setIsDeleteDialogOpen(true);
                            }}
                            disabled={photosPending || deleting}
                            variant="danger"
                            size="sm"
                            className="h-11 w-11 lg:h-8 lg:w-8 !p-0 rounded-lg bg-white"
                            title="ลบบันทึก"
                        >
                            <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        </Button>
                    </div>
                )}
            </div>

            {/* Body */}
            <div className="p-5 space-y-4">
                {/* Teacher info */}
                <div className="flex items-center gap-2 text-sm text-gray-600">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-500 shadow-sm">
                        <User className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                    <span className="font-medium">{visit.teacherName}</span>
                    <span className="text-gray-400">({visit.teacherRole})</span>
                </div>

                {/* Description */}
                <div>
                    <p className="text-gray-700 text-sm leading-relaxed whitespace-pre-wrap">
                        {visit.description}
                    </p>
                </div>

                {/* Photos grid */}
                {photos.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                        {photos.map((photo: HomeVisitPhotoData, index: number) => (
                            <div
                                key={photo.id}
                                className="relative aspect-square rounded-xl overflow-hidden border border-emerald-100 cursor-pointer hover:ring-2 hover:ring-emerald-300 transition-base"
                                role="button"
                                tabIndex={0}
                                aria-label={photo.fileName}
                                onClick={(event) => {
                                    event.currentTarget.focus();
                                    setViewerIndex(index);
                                }}
                                onKeyDown={(event) => {
                                    if (
                                        event.key === "Enter" ||
                                        event.key === " "
                                    ) {
                                        event.preventDefault();
                                        setViewerIndex(index);
                                    }
                                }}
                            >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={photo.fileUrl}
                                    alt={photo.fileName}
                                    className="w-full h-full object-cover"
                                />
                            </div>
                        ))}
                    </div>
                )}

                {photos.length === 0 && (
                    <div className="flex items-center gap-2 text-sm text-gray-400">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-400 shadow-sm">
                            <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                        ไม่มีรูปภาพ
                    </div>
                )}

                {!readOnly && isPhotoEditorOpen && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                        <HomeVisitPhotoUploader
                            homeVisitId={visit.id}
                            photos={photos}
                            onPhotosChange={handlePhotosChange}
                            onPendingChange={(pending) => {
                                photoPending.current = pending;
                                setPhotosPending(pending);
                            }}
                        />
                    </div>
                )}

                {/* Next scheduled date */}
                {visit.nextScheduledDate && (
                    <div className="flex items-center gap-2 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-xl">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-amber-200 bg-white text-amber-600 shadow-sm">
                            <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                        <span className="text-sm font-medium text-amber-700">
                            นัดครั้งถัดไป: {formatDate(visit.nextScheduledDate)}
                        </span>
                    </div>
                )}
            </div>

            {/* Full-screen viewer */}
            {viewerIndex !== null && (
                <HomeVisitPhotoViewer
                    photos={photos}
                    initialIndex={viewerIndex}
                    onClose={() => setViewerIndex(null)}
                />
            )}

            <ConfirmDialog
                care
                isOpen={isDeleteDialogOpen}
                title="ยืนยันการลบบันทึก"
                message="ต้องการลบบันทึกการเยี่ยมบ้านนี้หรือไม่? รูปภาพทั้งหมดจะถูกลบด้วย"
                confirmLabel="ลบบันทึก"
                cancelLabel="ยกเลิก"
                isLoading={deleting}
                error={deleteError}
                onCancel={() => {
                    if (!deleteLock.current) {
                        setIsDeleteDialogOpen(false);
                    }
                }}
                onConfirm={handleDeleteConfirm}
            />
        </div>
    );
}
