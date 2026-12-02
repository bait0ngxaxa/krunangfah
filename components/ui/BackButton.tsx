"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

interface BackButtonProps {
    href: string;
    label?: string;
    className?: string;
    prefetch?: boolean;
}

export function BackButton({
    href,
    label = "กลับหน้า Dashboard",
    className = "",
    prefetch,
}: BackButtonProps) {
    return (
        <div className={`mb-6 ${className}`}>
            <Link
                href={href}
                prefetch={prefetch}
                className="group inline-flex items-center gap-2 text-muted-on-tint hover:text-emerald-600 font-medium transition-base hover:bg-surface/80 hover:shadow-sm px-4 py-2 rounded-full border border-transparent hover:border-emerald-200 focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
            >
                <ArrowLeft
                    className="w-5 h-5 group-hover:-translate-x-1 transition-transform"
                    aria-hidden="true"
                />
                <span>{label}</span>
            </Link>
        </div>
    );
}
