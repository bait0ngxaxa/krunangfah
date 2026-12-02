import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

type EmptyStateVariant = "neutral" | "emerald";

interface EmptyStateProps {
    icon: LucideIcon;
    title: ReactNode;
    description?: ReactNode;
    className?: string;
    variant?: EmptyStateVariant;
}

function getVariantClass(variant: EmptyStateVariant): string {
    if (variant === "emerald") {
        return "bg-emerald-50/50 border-emerald-200";
    }
    return "bg-canvas/50 border-subtle";
}

export function EmptyState({
    icon: Icon,
    title,
    description,
    className,
    variant = "neutral",
}: EmptyStateProps) {
    return (
        <div
            className={cn(
                "text-center rounded-xl border-2 border-dashed",
                getVariantClass(variant),
                className,
            )}
        >
            <Icon className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-muted-on-tint font-bold">{title}</p>
            {description && (
                <p className="text-muted-on-tint text-sm mt-1 font-medium">
                    {description}
                </p>
            )}
        </div>
    );
}
