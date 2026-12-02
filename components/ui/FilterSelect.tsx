import type { LucideIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

export type FilterSelectVariant = "card" | "field";

interface FilterSelectProps {
    icon: LucideIcon;
    label: string;
    id: string;
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    variant?: FilterSelectVariant;
    compactOnMobile?: boolean;
    children: ReactNode;
}

export function FilterSelect({
    icon: Icon,
    label,
    id,
    value,
    onChange,
    disabled = false,
    variant = "card",
    compactOnMobile = false,
    children,
}: FilterSelectProps): ReactElement {
    const select = (
        <select
            id={id}
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            className={
                variant === "field"
                    ? "h-10 w-full min-w-0 cursor-pointer truncate rounded-xl border border-control bg-surface px-3 text-sm font-medium text-slate-700 outline-none transition-colors hover:border-focus focus-visible:border-focus focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:border-disabled-border disabled:bg-disabled-surface disabled:text-disabled-text"
                    : `w-full min-w-0 cursor-pointer truncate rounded-xl border border-control bg-surface px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm outline-none transition-colors hover:border-focus focus-visible:border-focus focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:border-disabled-border disabled:bg-disabled-surface disabled:text-disabled-text disabled:shadow-none sm:flex-1${compactOnMobile ? " max-lg:min-h-11 max-lg:px-3" : ""}`
            }
        >
            {children}
        </select>
    );

    if (variant === "field") {
        return (
            <div className="grid min-w-0 gap-1.5">
                <label
                    htmlFor={id}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-body"
                >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                    {label}
                </label>
                {select}
            </div>
        );
    }

    return (
        <div className={`relative overflow-hidden rounded-2xl border border-subtle bg-surface/90 p-4 shadow-sm${compactOnMobile ? " max-lg:p-3" : ""}`}>
            <div className="pointer-events-none absolute -top-10 -right-10 h-24 w-24 rounded-full bg-jade/10 glow-blob-k125" />
            <div className="relative flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                <label
                    htmlFor={id}
                    className={`inline-flex items-center gap-1.5 text-sm font-semibold text-body${compactOnMobile ? " max-lg:min-w-0 max-lg:wrap-anywhere lg:whitespace-nowrap" : "whitespace-nowrap"}`}
                >
                    <span className={`inline-flex h-6 w-6 items-center justify-center rounded-lg border border-subtle bg-surface text-accent shadow-sm${compactOnMobile ? " max-lg:shrink-0" : ""}`}>
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    {label}
                </label>
                {select}
            </div>
        </div>
    );
}
