import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes, ReactElement } from "react";
import { forwardRef } from "react";
import { cn } from "@/lib/utils/cn";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonVariantOptions {
    variant?: ButtonVariant;
    size?: ButtonSize;
    fullWidth?: boolean;
    className?: string;
}

const BASE_BUTTON_CLASS =
    "ui-button inline-flex items-center justify-center gap-2 font-semibold border transition-colors";

function getSizeClass(size: ButtonSize): string {
    switch (size) {
        case "sm":
            return "px-3 py-2 text-sm rounded-xl";
        case "md":
            return "px-4 py-2.5 text-sm rounded-xl";
        case "lg":
            return "px-6 py-3 text-base rounded-2xl";
    }
}

export function buttonVariants({
    variant = "secondary",
    size = "md",
    fullWidth = false,
    className,
}: ButtonVariantOptions = {}): string {
    return cn(
        BASE_BUTTON_CLASS,
        `ui-button--${variant}`,
        getSizeClass(size),
        fullWidth ? "w-full" : "",
        className,
    );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
    size?: ButtonSize;
    fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
    ({
        className, variant, size, fullWidth, disabled, "aria-busy": busy, ...props
    }, ref) => {
        return (
            <button
                ref={ref}
                className={buttonVariants({ variant, size, fullWidth, className })}
                {...props}
                disabled={disabled || busy === true || busy === "true"}
                aria-busy={busy}
            />
        );
    },
);

Button.displayName = "Button";

export function ButtonSpinner({ className = "size-4" }: { className?: string } = {}): ReactElement {
    return (
        <Loader2
            aria-hidden="true"
            className={cn("shrink-0 motion-safe:animate-spin", className)}
        />
    );
}
