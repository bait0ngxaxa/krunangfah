"use client";

import { useState, type ReactElement } from "react";
import { CareDialog } from "@/components/ui/CareDialog";
import { X, ChevronLeft, ChevronRight } from "lucide-react";
import type { HomeVisitPhotoData } from "@/lib/actions/home-visit.actions";

interface HomeVisitPhotoViewerProps {
    photos: HomeVisitPhotoData[];
    initialIndex: number;
    onClose: () => void;
}

export function HomeVisitPhotoViewer({
    photos,
    initialIndex,
    onClose,
}: HomeVisitPhotoViewerProps): ReactElement | null {
    const [currentIndex, setCurrentIndex] = useState(initialIndex);
    const currentPhoto = photos.at(currentIndex);
    if (!currentPhoto) return null;

    return (
        <CareDialog
            className="care-photo-viewer m-0 h-dvh max-h-none w-full max-w-none bg-black/90 p-0 open:flex items-center justify-center text-white"
            onDismiss={onClose}
            aria-label={currentPhoto.fileName}
            onKeyDown={(event) => {
                if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                    event.preventDefault();
                    const offset = event.key === "ArrowLeft" ? -1 : 1;
                    setCurrentIndex((index) => Math.min(photos.length - 1, Math.max(0, index + offset)));
                }
            }}
        >
            <button
                type="button"
                onClick={onClose}
                aria-label="ปิดตัวแสดงรูปภาพ"
                className="absolute top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] z-10 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-surface/45 bg-surface/10 text-white backdrop-blur-sm transition-colors hover:bg-surface/20"
            >
                <X className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="absolute top-[max(1rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 px-4 py-1.5 bg-surface/10 rounded-full text-white text-sm font-medium">
                {currentIndex + 1} / {photos.length}
            </div>

                <button
                    type="button"
                    onClick={() => {
                        setCurrentIndex((prev) => prev - 1);
                    }}
                    disabled={currentIndex === 0}
                    aria-label="รูปก่อนหน้า"
                    className="absolute left-[max(1rem,env(safe-area-inset-left))] disabled:invisible inline-flex h-12 w-12 items-center justify-center rounded-xl border border-surface/45 bg-surface/10 text-white backdrop-blur-sm transition-colors hover:bg-surface/20"
                >
                    <ChevronLeft className="w-7 h-7" aria-hidden="true" />
                </button>

                <button
                    type="button"
                    onClick={() => {
                        setCurrentIndex((prev) => prev + 1);
                    }}
                    disabled={currentIndex === photos.length - 1}
                    aria-label="รูปถัดไป"
                    className="absolute right-[max(1rem,env(safe-area-inset-right))] disabled:invisible inline-flex h-12 w-12 items-center justify-center rounded-xl border border-surface/45 bg-surface/10 text-white backdrop-blur-sm transition-colors hover:bg-surface/20"
                >
                    <ChevronRight className="w-7 h-7" aria-hidden="true" />
                </button>

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
                src={currentPhoto.fileUrl}
                alt={currentPhoto.fileName}
                className="max-h-[85dvh] max-w-[90vw] object-contain rounded-lg"
            />
        </CareDialog>
    );
}
