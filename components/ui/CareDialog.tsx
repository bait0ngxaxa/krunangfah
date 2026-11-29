"use client";

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef, type ReactElement } from "react";

type CareDialogProps = Pick<
    ComponentPropsWithoutRef<"dialog">,
    "children" | "className" | "aria-label" | "aria-labelledby" | "aria-describedby" | "role" | "onKeyDown"
> & {
    onDismiss: () => void;
    dismissOnEscape?: boolean;
    dismissOnBackdrop?: boolean;
};

export function CareDialog({
    onDismiss,
    dismissOnEscape = true,
    dismissOnBackdrop = false,
    className,
    ...props
}: CareDialogProps): ReactElement {
    const dialog = useRef<HTMLDialogElement>(null);
    const backdropPointerDown = useRef(false);

    useLayoutEffect(() => {
        const element = dialog.current;
        if (!element) return;
        const parent = element.parentElement?.closest<HTMLDialogElement>("dialog:modal");
        element.showModal();
        return () => {
            element.close();
            if (parent) {
                queueMicrotask(() => {
                    if (parent.matches("dialog:modal") && !parent.contains(document.activeElement)) {
                        parent.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
                    }
                });
            }
        };
    }, []);

    return (
        <dialog
            {...props}
            ref={dialog}
            data-care-dialog
            className={className}
            onCancel={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (dismissOnEscape) onDismiss();
            }}
            onPointerDown={(event) => {
                const panel = event.currentTarget;
                const rect = panel.getBoundingClientRect();
                backdropPointerDown.current = event.target === panel &&
                    (event.clientX < rect.left || event.clientX >= rect.right ||
                        event.clientY < rect.top || event.clientY >= rect.bottom);
            }}
            onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                if (dismissOnBackdrop && backdropPointerDown.current &&
                    event.target === event.currentTarget &&
                    (event.clientX < rect.left || event.clientX >= rect.right ||
                        event.clientY < rect.top || event.clientY >= rect.bottom)) {
                    onDismiss();
                }
                backdropPointerDown.current = false;
            }}
        />
    );
}
