"use client";

import { useState } from "react";
import { CareDialog } from "@/components/ui/CareDialog";
import Image from "next/image";
import { Eye, X, Check, ImageIcon } from "lucide-react";
import { getWorksheetNames } from "@/components/activity/ActivityWorkspace/constants";
import { Button } from "@/components/ui/Button";

interface WorksheetUpload {
    id: string;
    fileName: string;
    fileUrl: string;
}

interface WorksheetPreviewButtonProps {
    uploads: WorksheetUpload[];
    isCompleted: boolean;
    activityNumber: number;
}

export function WorksheetPreviewButton({
    uploads,
    isCompleted,
    activityNumber,
}: WorksheetPreviewButtonProps) {
    const [previewFile, setPreviewFile] = useState<{
        url: string;
        name: string;
    } | null>(null);

    if (!isCompleted || uploads.length === 0) {
        return (
            <span
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium ${
                    isCompleted
                        ? "bg-green-100 text-green-700"
                        : "bg-yellow-100 text-yellow-700"
                }`}
            >
                {isCompleted ? (
                    <>
                        <Check className="w-3 h-3" aria-hidden="true" />
                        เสร็จแล้ว
                    </>
                ) : (
                    "กำลังทำ"
                )}
            </span>
        );
    }

    return (
        <>
            {previewFile && (
                <CareDialog
                    className="care-dialog-form w-full sm:max-w-5xl open:flex flex-col overflow-hidden rounded-3xl border border-surface/60 bg-surface/95 shadow-dialog-large motion-safe:animate-zoom-in"
                    onDismiss={() => setPreviewFile(null)}
                    dismissOnBackdrop
                    aria-label={previewFile.name}
                >
                    <div className="flex items-center justify-between border-b border-subtle bg-surface px-4 py-4 sm:px-8 sm:py-5">
                        <h3 className="min-w-0 wrap-anywhere font-bold text-heading flex items-center gap-3 text-lg">
                            <span className="p-2 rounded-lg bg-surface border border-emerald-200 text-emerald-600 shadow-sm">
                                <ImageIcon className="w-5 h-5" aria-hidden="true" />
                            </span>
                            {previewFile.name}
                        </h3>
                        <button
                            onClick={() => setPreviewFile(null)}
                            aria-label="ปิดหน้าต่างพรีวิวไฟล์"
                            className="inline-flex h-11 w-11 shrink-0 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-subtle bg-surface text-muted-on-tint transition-base duration-300 hover:rotate-90 hover:bg-selection hover:text-body"
                        >
                            <X className="w-5 h-5" aria-hidden="true" />
                        </button>
                    </div>
                    <div className="min-h-0 flex-1 overflow-auto bg-canvas/50 p-3 sm:p-6">
                        <div className="flex justify-center">
                            <Image
                                src={previewFile.url}
                                alt={previewFile.name}
                                width={1200}
                                height={900}
                                className="w-auto h-auto max-h-[70dvh] rounded-xl shadow-lg"
                                style={{ objectFit: "contain" }}
                                unoptimized
                                onError={() => setPreviewFile(null)}
                            />
                        </div>
                    </div>
                </CareDialog>
            )}

            <div className="flex items-center gap-3 flex-wrap justify-start">
                <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-bold bg-green-100 text-green-700 border border-green-200 shadow-sm">
                    <span className="w-4 h-4 rounded-full bg-green-500 text-white flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" aria-hidden="true" />
                    </span>
                    เสร็จแล้ว
                </span>
                {uploads.map((upload, index) => {
                    const worksheetName =
                        getWorksheetNames(activityNumber).at(index);

                    return (
                        <Button
                            key={upload.id}
                            onClick={(event) => {
                                event.currentTarget.focus();
                                setPreviewFile({
                                    url: upload.fileUrl,
                                    name: upload.fileName,
                                });
                            }}
                            variant="secondary"
                            size="sm"
                            className="rounded-full px-4 py-1.5 text-xs group max-lg:min-h-11"
                        >
                            <Eye
                                className="w-3.5 h-3.5 group-hover:scale-110 transition-transform"
                                aria-hidden="true"
                            />
                            <span>
                                {worksheetName || `ใบงานที่ ${index + 1}`}
                            </span>
                        </Button>
                    );
                })}
            </div>
        </>
    );
}
