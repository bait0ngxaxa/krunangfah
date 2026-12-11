import type { ReactElement, ReactNode } from "react";
import { BrandIcon } from "@/components/ui/BrandIcon";
import type { BrandIconName } from "@/lib/constants/brand-icons";
import { cn } from "@/lib/utils/cn";

type HeaderVariant = "brand" | "neutral";

interface PageHeaderCardProps {
    icon: BrandIconName;
    title: ReactNode;
    description?: ReactNode;
    variant?: HeaderVariant;
    className?: string;
}

interface VariantStyle {
    container: string;
    accent: string;
}

function getVariantStyle(variant: HeaderVariant): VariantStyle {
    if (variant === "brand") {
        return {
            container:
                "relative bg-surface rounded-4xl border-2 border-subtle shadow-sm p-5 sm:p-6 overflow-hidden",
            accent: "absolute -top-12 -right-12 w-28 h-28 bg-action/10 rounded-full glow-blob-k225 pointer-events-none",
        };
    }

    return {
        container:
            "relative bg-surface rounded-2xl border-2 border-subtle shadow-sm p-5 sm:p-6 overflow-hidden",
        accent: "",
    };
}

export function PageHeaderCard({
    icon,
    title,
    description,
    variant = "brand",
    className,
}: PageHeaderCardProps): ReactElement {
    const style = getVariantStyle(variant);

    return (
        <div className={cn(style.container, className)}>
            {style.accent && <div className={style.accent} />}

            <div className="relative flex items-center gap-4">
                <BrandIcon name={icon} variant="brand" size={40} />

                <div className="min-w-0 flex-1">
                    <h1 className="text-lg sm:text-xl font-extrabold text-heading tracking-tight">
                        {title}
                    </h1>
                    {description && (
                        <p className="text-sm text-muted-on-tint">{description}</p>
                    )}
                </div>
            </div>
        </div>
    );
}
