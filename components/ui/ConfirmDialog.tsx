"use client";

import { useId, type ReactElement } from "react";
import { CareDialog } from "@/components/ui/CareDialog";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface ConfirmDialogProps {
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    isLoading?: boolean;
    care?: boolean;
    error?: string | null;
    onConfirm: () => void;
    onCancel: () => void;
}

export function ConfirmDialog({
    isOpen,
    title,
    message,
    confirmLabel = "ยืนยัน",
    cancelLabel = "ยกเลิก",
    isLoading = false,
    care = false,
    error,
    onConfirm,
    onCancel,
}: ConfirmDialogProps): ReactElement | null {
    const titleId = useId();
    const descriptionId = useId();
    if (!isOpen) return null;

    const dismiss = (): void => {
        if (!isLoading) onCancel();
    };
    const content = (
        <>
            <div className="border-b border-gray-200 bg-white px-6 py-5">
                <div className="flex items-start gap-3">
                    <div className="shrink-0 w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
                        <AlertTriangle className="w-5 h-5 text-red-500" />
                    </div>
                    <div>
                        <h3
                            id={titleId}
                            className="text-base font-bold text-red-700"
                        >
                            {title}
                        </h3>
                        <p id={descriptionId} className="mt-1 text-sm text-red-600">{message}</p>
                    </div>
                </div>
            </div>
            <div className="px-6 py-5">
                {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
                <div className="flex flex-wrap gap-3">
                    <Button
                        type="button"
                        onClick={onCancel}
                        disabled={isLoading}
                        variant="secondary"
                        size="md"
                        className="flex-1"
                    >
                        {cancelLabel}
                    </Button>
                    <Button
                        type="button"
                        onClick={onConfirm}
                        disabled={isLoading}
                        variant="danger"
                        size="md"
                        className="flex-1"
                    >
                        {isLoading ? (
                            <span className="flex items-center justify-center gap-2">
                                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/50 border-t-white" />
                                กำลังดำเนินการ…
                            </span>
                        ) : (
                            confirmLabel
                        )}
                    </Button>
                </div>
            </div>
        </>
    );
    const panel = "w-full max-w-sm overflow-hidden rounded-2xl border border-white/60 bg-white/95 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.65)] motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-200";

    if (care) {
        return (
            <CareDialog
                className={`care-dialog-sheet m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto ${panel} overflow-x-hidden`}
                role="alertdialog"
                aria-labelledby={titleId}
                aria-describedby={descriptionId}
                onDismiss={dismiss}
                dismissOnBackdrop
            >
                {content}
            </CareDialog>
        );
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
            style={{ overscrollBehavior: "contain" }}
            onClick={dismiss}
        >
            <div
                className="w-full max-w-sm animate-in fade-in zoom-in-95 duration-200 overflow-hidden rounded-2xl border border-white/60 bg-white/95 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.65)]"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={descriptionId}
                onClick={(e) => e.stopPropagation()}
            >
                {content}
            </div>
        </div>
    );
}
