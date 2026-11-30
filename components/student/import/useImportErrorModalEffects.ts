"use client";

import { type RefObject, useEffectEvent, useLayoutEffect } from "react";

const FOCUSABLE_SELECTOR = [
    "a[href]",
    "button:not([disabled])",
    "textarea:not([disabled])",
    "input:not([disabled])",
    "select:not([disabled])",
    "[tabindex]:not([tabindex='-1'])",
].join(",");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
    return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
        .filter((element) => !element.hasAttribute("aria-hidden"))
        .filter((element) => element.tabIndex >= 0);
}

export function useImportErrorModalEffects({
    isOpen,
    onClose,
    modalRef,
    fallbackFocusRef,
}: {
    isOpen: boolean;
    onClose: () => void;
    modalRef: RefObject<HTMLDivElement | null>;
    fallbackFocusRef?: RefObject<HTMLElement | null>;
}): void {
    const dismiss = useEffectEvent((): void => onClose());
    const focusFallback = useEffectEvent((): void => {
        // The preview control may mount after the dialog or disappear on unmount.
        const target = fallbackFocusRef?.current;
        if (target?.isConnected) target.focus();
    });

    useLayoutEffect(() => {
        const modal = modalRef.current;
        if (!isOpen || !modal) return;

        const previousActiveElement = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        (getFocusableElements(modal)[0] ?? modal).focus();

        const handleKeyDown = (event: KeyboardEvent): void => {
            if (event.key === "Escape") {
                event.preventDefault();
                if (!event.repeat) dismiss();
                return;
            }

            if (event.key !== "Tab") return;

            const focusableElements = getFocusableElements(modal);
            const firstElement = focusableElements[0];
            const lastElement = focusableElements.at(-1);
            if (!firstElement || !lastElement) {
                event.preventDefault();
                modal.focus();
                return;
            }

            if (!modal.contains(document.activeElement) || document.activeElement === modal) {
                event.preventDefault();
                (event.shiftKey ? lastElement : firstElement).focus();
                return;
            }

            if (event.shiftKey && document.activeElement === firstElement) {
                event.preventDefault();
                lastElement.focus();
                return;
            }

            if (!event.shiftKey && document.activeElement === lastElement) {
                event.preventDefault();
                firstElement.focus();
            }
        };

        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            document.removeEventListener("keydown", handleKeyDown);
            if (previousActiveElement instanceof HTMLElement &&
                previousActiveElement !== document.body &&
                previousActiveElement.isConnected &&
                !modal.contains(previousActiveElement) &&
                !previousActiveElement.matches(":disabled")) {
                previousActiveElement.focus();
            } else {
                focusFallback();
            }
        };
    }, [isOpen, modalRef]);
}
