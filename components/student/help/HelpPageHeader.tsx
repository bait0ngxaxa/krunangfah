import type { ReactElement } from "react";
import { BrandIcon } from "@/components/ui/BrandIcon";
import type { BrandIconName } from "@/lib/constants/brand-icons";
import type { ColorTheme } from "@/lib/config/help-page-config";

interface HelpPageHeaderProps {
    studentName: string;
    config: ColorTheme;
    icon?: BrandIconName;
    title?: string;
}

export function HelpPageHeader({
    studentName,
    config,
    icon = "care",
    title = "ระบบใบงานช่วยเหลือนักเรียน",
}: HelpPageHeaderProps): ReactElement {
    return (
        <div className="relative mb-6 overflow-hidden rounded-2xl border border-subtle/80 bg-linear-to-br from-surface to-canvas p-4 text-center shadow-summary sm:mb-8 sm:rounded-3xl sm:p-8">
            <div className="relative z-10">
                <BrandIcon name={icon} variant="brand" size={40} className="mx-auto mb-5 sm:mb-6" />

                <h1 className="mb-3 text-2xl font-bold tracking-tight text-heading sm:text-3xl md:text-4xl">
                    {title}
                </h1>

                <div
                    className={`inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl border bg-surface/90 px-3 py-2 shadow-sm sm:rounded-full sm:px-4 ${config.borderColor}`}
                >
                    <span className="min-w-0 max-w-full wrap-anywhere font-bold text-body">
                        {studentName}
                    </span>
                    <span className={config.separatorColor} aria-hidden="true">•</span>
                    <span className={`${config.textColor} font-medium`}>
                        {config.text}
                    </span>
                </div>
            </div>
        </div>
    );
}
