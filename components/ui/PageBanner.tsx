import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandIcon } from "@/components/ui/BrandIcon";
import type { BrandIconName } from "@/lib/constants/brand-icons";
import type { ReactElement, ReactNode } from "react";

export interface PageBannerProps {
    title: string;
    subtitle?: ReactNode;
    icon?: BrandIconName;
    imageSrc?: string;
    imageAlt?: string;
    imageContainerClassName?: string;
    compactMobile?: boolean;
    imageSizes?: string;
    imageDimensions?: { width: number; height: number };

    // Theme options
    bgClassName?: string;
    borderClassName?: string;
    bgImage?: string;

    // Actions
    actionNode?: ReactNode;
    showBackButton?: boolean;
    backUrl?: string;
    backLabel?: string;
}

export function PageBanner({
    title,
    subtitle,
    icon,
    imageSrc,
    imageAlt = "Banner Illustration",
    imageContainerClassName,
    compactMobile = false,
    imageDimensions = { width: 600, height: 500 },
    imageSizes = "(min-width: 1024px) 680px, (min-width: 640px) 560px, 280px",
    bgClassName = "bg-emerald-50",
    borderClassName = "border-subtle",
    bgImage = "/image/login_bg.webp",
    actionNode,
    showBackButton = true,
    backUrl = "/dashboard",
    backLabel = "กลับหน้าหลัก",
}: PageBannerProps): ReactElement {
    return (
        <div
            className={`relative w-full overflow-hidden shadow-md border-b-[3px] ${compactMobile ? "sm:max-lg:grid sm:max-lg:grid-cols-2 sm:max-lg:items-center lg:min-h-[360px]" : "min-h-[260px] sm:min-h-[320px] md:min-h-[360px]"} ${bgClassName} ${borderClassName}`}
        >
            {bgImage && (
                <Image
                    src={bgImage}
                    alt=""
                    fill
                    sizes="100vw"
                    className="object-cover object-[center_75%]"
                    priority
                />
            )}

            <div className={`relative z-20 max-w-7xl mx-auto w-full h-full px-4 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col sm:flex-row justify-between items-start gap-4${compactMobile && showBackButton ? " sm:max-lg:flex-col" : ""}`}>
                {/* Content Layer */}
                <div className={`text-heading relative z-20 ${compactMobile ? "max-lg:min-w-0 max-lg:w-full max-lg:wrap-anywhere" : ""}`}>
                    {icon && (
                        <BrandIcon
                            name={icon}
                            variant="brand"
                            size={imageSrc ? 32 : 40}
                            className="mb-2 sm:mb-4"
                        />
                    )}
                    <h1 className="text-[28px] sm:text-[42px] font-extrabold mb-2 sm:mb-3 tracking-tight leading-none text-heading">
                        {title}
                    </h1>

                    {subtitle && (
                        <div className="font-bold text-sm sm:text-lg leading-snug text-heading">
                            {subtitle}
                        </div>
                    )}

                    {actionNode && (
                        <div className={compactMobile ? "mt-3 lg:mt-8" : "mt-5 sm:mt-8"}>{actionNode}</div>
                    )}
                </div>

                {/* Top Right Action - Back Button */}
                {showBackButton && (
                    <div className="w-full sm:w-auto flex justify-end sm:justify-start">
                        <Link
                            href={backUrl}
                            className={`inline-flex items-center gap-1.5 px-3 sm:px-6 py-1.5 sm:py-2.5 ui-button ui-button--secondary border-2 rounded-full font-bold text-xs sm:text-base transition-colors shadow-sm relative z-30 ${compactMobile ? "max-lg:min-h-11 max-lg:max-w-full max-lg:wrap-anywhere" : ""}`}
                        >
                            <ArrowLeft
                                className={`w-4 h-4 sm:w-[18px] sm:h-[18px] stroke-3 ${compactMobile ? "max-lg:shrink-0" : ""}`}
                                aria-hidden="true"
                            />
                            {backLabel}
                        </Link>
                    </div>
                )}
            </div>

            {/* Image Layer - Absolute Positioned to Bottom Center */}
            {imageSrc && (
                <div
                    className={
                        imageContainerClassName ??
                        "relative z-10 mx-auto mt-2 flex w-[260px] items-end pointer-events-none sm:w-[300px] md:absolute md:bottom-0 md:left-1/2 md:mt-0 md:w-[380px] md:-translate-x-1/2 lg:w-[460px]"
                    }
                >
                    <Image
                        src={imageSrc}
                        alt={imageAlt}
                        width={imageDimensions.width}
                        height={imageDimensions.height}
                        sizes={imageSizes}
                        className={`page-banner-illustration w-full h-auto object-contain object-bottom drop-shadow-lg ${compactMobile ? "lg:-mb-2" : "-mb-2"}`}
                        priority
                    />
                </div>
            )}
        </div>
    );
}
