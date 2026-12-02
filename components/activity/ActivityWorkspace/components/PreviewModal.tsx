import { CareDialog } from "@/components/ui/CareDialog";
import type { ReactElement } from "react";
import { X, ImageIcon } from "lucide-react";
import type { PreviewFile } from "../types";

interface PreviewModalProps {
    file: PreviewFile | null;
    onClose: () => void;
}

/**
 * Modal for previewing uploaded files
 */
export function PreviewModal({ file, onClose }: PreviewModalProps): ReactElement | null {
    if (!file) return null;

    return (
        <CareDialog
            className="care-dialog-form w-full sm:max-w-5xl open:flex flex-col overflow-hidden rounded-3xl border border-surface/60 bg-surface/95 shadow-dialog-large motion-safe:animate-zoom-in"
            aria-label={file.name}
            onDismiss={onClose}
            dismissOnBackdrop
        >
            <div className="flex items-center justify-between border-b border-subtle bg-surface px-4 py-3 sm:px-8 sm:py-5">
                <h3 className="min-w-0 wrap-anywhere font-bold text-heading flex items-center gap-3 text-lg">
                    <span className="p-2 bg-emerald-100 rounded-lg text-emerald-600">
                        <ImageIcon className="w-5 h-5" />
                    </span>
                    {file.name}
                </h3>
                <button
                    type="button"
                    aria-label="ปิดหน้าต่างพรีวิวไฟล์"
                    onClick={onClose}
                    className="shrink-0 rounded-full p-2.5 text-muted-on-tint transition-base duration-300 hover:rotate-90 hover:bg-selection hover:text-body"
                >
                    <X className="w-6 h-6" />
                </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-canvas/50 p-3 sm:p-6">
                <div className="flex justify-center">
                    {/* ใช้ <img> เพราะไฟล์ serve ผ่าน API route ที่ต้อง auth — next/image optimization ไม่มี session */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        src={file.url}
                        alt={file.name}
                        className="w-auto h-auto max-h-[70dvh] rounded-xl shadow-lg object-contain"
                    />
                </div>
            </div>
        </CareDialog>
    );
}
