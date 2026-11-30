"use client";

import { type ReactElement, type ReactNode, type RefObject, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useImportErrorModalEffects } from "./useImportErrorModalEffects";

interface ImportErrorModalProps {
    error?: string | null;
    title: string;
    description: string;
    onClose: () => void;
    children?: ReactNode;
    tone?: "danger" | "warning";
    open?: boolean;
    fallbackFocusRef?: RefObject<HTMLElement | null>;
}

interface StructuredImportError {
    summary: string | null;
    items: string[];
}

const TONE_STYLES = {
    danger: {
        border: "border-red-100",
        header: "border-red-100 bg-red-50",
        iconBg: "bg-red-100",
        icon: "text-red-500",
        title: "text-red-700",
        description: "text-red-600",
        close: "text-red-700 hover:bg-red-100 focus-visible:ring-red-200",
        content: "border-red-100 bg-red-50/70 text-red-700",
        summary: "text-red-800",
        item: "border-red-100 text-red-800",
        itemIndex: "bg-red-50 text-red-500",
        footer: "border-gray-100",
        buttonVariant: "danger" as const,
    },
    warning: {
        border: "border-amber-100",
        header: "border-amber-100 bg-amber-50",
        iconBg: "bg-amber-100",
        icon: "text-amber-600",
        title: "text-amber-800",
        description: "text-amber-700",
        close:
            "text-amber-800 hover:bg-amber-100 focus-visible:ring-amber-200",
        content: "border-amber-100 bg-amber-50/70 text-amber-800",
        summary: "text-amber-900",
        item: "border-amber-100 text-amber-900",
        itemIndex: "bg-amber-50 text-amber-600",
        footer: "border-gray-100",
        buttonVariant: "primary" as const,
    },
};

function parseImportError(error: string): StructuredImportError {
    const lines = error
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);

    if (lines.length <= 1) {
        return {
            summary: lines[0] ?? null,
            items: [],
        };
    }

    const [firstLine, ...restLines] = lines;
    const hasSummary = !/^(?:[-*]|\d+[.)]|แถว(?:ที่|\s+\d+)|row\s+\d+)/i.test(firstLine);
    const items = hasSummary ? restLines : lines;

    return {
        summary: hasSummary ? firstLine : null,
        items,
    };
}

/**
 * Blocking error modal for failed student imports.
 */
export function ImportErrorModal({
    error,
    title,
    description,
    onClose,
    children,
    tone = "danger",
    open,
    fallbackFocusRef,
}: ImportErrorModalProps): ReactElement | null {
    const isOpen = open ?? !!error;
    const titleId = useId();
    const descriptionId = useId();
    const messageId = useId();
    const modalRef = useRef<HTMLDivElement>(null);

    useImportErrorModalEffects({ isOpen, onClose, modalRef, fallbackFocusRef });

    if (!isOpen) {
        return null;
    }

    const styles =
        tone === "warning" ? TONE_STYLES.warning : TONE_STYLES.danger;
    const errorDetails = error ? parseImportError(error) : null;

    const count = children ? 0 : errorDetails?.items.length ?? 0;

    const modal = (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-sm sm:p-6"
            style={{ overscrollBehavior: "contain" }}
            onClick={onClose}
        >
            <div
                ref={modalRef}
                className={`relative grid max-h-[calc(100dvh-2rem)] w-full max-w-xl motion-safe:animate-in grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-2xl border ${styles.border} bg-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.65)] motion-safe:fade-in motion-safe:zoom-in-95 duration-200 sm:max-h-[calc(100dvh-3rem)]`}
                role="alertdialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={count > 0 ? descriptionId : `${descriptionId} ${messageId}`}
                tabIndex={-1}
                onClick={(event) => event.stopPropagation()}
            >
                <div
                    className={`border-b ${styles.header} px-4 py-4 sm:px-6 sm:py-5`}
                >
                    <div className="flex items-start gap-3 pr-9">
                        <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${styles.iconBg}`}
                        >
                            <AlertTriangle
                                className={`h-5 w-5 ${styles.icon}`}
                            />
                        </div>
                        <div className="min-w-0">
                            <h3
                                id={titleId}
                                className={`break-words text-base font-bold ${styles.title}`}
                            >
                                {title}
                            </h3>
                            <p
                                id={descriptionId}
                                className={`mt-1 break-words text-sm ${styles.description}`}
                            >
                                {description}
                            </p>
                            {count > 0 && (
                                <p className={`mt-1 break-words text-sm font-semibold ${styles.summary}`}>
                                    พบรายละเอียดที่ต้องแก้ไข {count} รายการ
                                </p>
                            )}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="ปิดหน้าต่างแจ้งข้อผิดพลาด"
                        className={`absolute right-3 top-3 inline-flex h-11 w-11 lg:right-4 lg:top-4 lg:h-9 lg:w-9 items-center justify-center rounded-lg transition-base focus-visible:outline-none focus-visible:ring-2 ${styles.close}`}
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
                <div className="min-h-0 overflow-hidden px-4 py-4 sm:px-6 sm:py-5">
                    <div
                        id={messageId}
                        role={count > 0 ? "region" : undefined}
                        aria-label={count > 0 ? "รายละเอียดที่ต้องแก้ไข" : undefined}
                        tabIndex={0}
                        className={`max-h-full min-h-0 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 rounded-xl border p-4 text-sm leading-6 ${styles.content}`}
                    >
                        {children}
                        {!children && errorDetails?.summary && (
                            <p
                                className={`break-words font-medium ${styles.summary}`}
                            >
                                {errorDetails.summary}
                            </p>
                        )}
                        {!children && errorDetails?.items.length ? (
                            <div
                                className={
                                    errorDetails.summary ? "mt-3" : undefined
                                }
                            >
                                <ul className="mt-3 space-y-2">
                                    {errorDetails.items.map(
                                        (item, index) => (
                                            <li
                                                key={`${index}-${item}`}
                                                className={`grid grid-cols-[1.75rem_minmax(0,1fr)] gap-2 rounded-lg border bg-white px-3 py-2 ${styles.item}`}
                                            >
                                                <span
                                                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${styles.itemIndex}`}
                                                >
                                                    {index + 1}
                                                </span>
                                                <span className="min-w-0 break-words">
                                                    {item}
                                                </span>
                                            </li>
                                        ),
                                    )}
                                </ul>
                            </div>
                        ) : null}
                    </div>
                </div>
                <div
                    className={`flex justify-end border-t px-4 py-3 sm:px-6 sm:py-4 ${styles.footer}`}
                >
                    <Button
                        type="button"
                        onClick={onClose}
                        variant={styles.buttonVariant}
                        size="md"
                        className="min-w-28"
                    >
                        รับทราบ
                    </Button>
                </div>
            </div>
        </div>
    );

    if (typeof document === "undefined") {
        return modal;
    }

    return createPortal(modal, document.body);
}
