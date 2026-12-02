"use client";

import { useId, type ReactElement } from "react";
import { CareDialog } from "@/components/ui/CareDialog";
import { AlertTriangle } from "lucide-react";
import { Button, ButtonSpinner } from "@/components/ui/Button";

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
            <div className="border-b border-subtle bg-surface px-6 py-5">
                <div className="flex items-start gap-3">
                    <div className="shrink-0 w-10 h-10 rounded-full bg-danger-soft flex items-center justify-center">
                        <AlertTriangle className="w-5 h-5 text-danger" />
                    </div>
                    <div>
                        <h3
                            id={titleId}
                            className="text-base font-bold text-danger"
                        >
                            {title}
                        </h3>
                        <p id={descriptionId} className="mt-1 text-sm text-danger">{message}</p>
                    </div>
                </div>
            </div>
            <div className="px-6 py-5">
                {error && <p role="alert" className="mb-3 text-sm text-danger">{error}</p>}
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
                        aria-busy={isLoading}
                        variant="danger"
                        size="md"
                        className="flex-1 max-[360px]:px-1"
                    >
                        {isLoading ? (
                            <span className="flex min-w-0 items-center justify-center gap-1 sm:gap-2">
                                <ButtonSpinner />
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
    const panel = "w-full max-w-sm overflow-hidden rounded-2xl border border-surface/60 bg-surface/95 shadow-dialog motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-200";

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
            className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 backdrop-blur-sm"
            style={{ overscrollBehavior: "contain" }}
            onClick={dismiss}
        >
            <div
                className="w-full max-w-sm animate-in fade-in zoom-in-95 duration-200 overflow-hidden rounded-2xl border border-surface/60 bg-surface/95 shadow-dialog"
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
