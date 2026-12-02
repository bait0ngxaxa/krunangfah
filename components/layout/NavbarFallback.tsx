"use client";

import { usePathname } from "next/navigation";
import { Skeleton } from "@/components/ui/Skeleton";
import { getShellRoute } from "./navigation";

export function NavbarFallback(): React.ReactElement {
    const route = getShellRoute(usePathname());

    return (
        <>
            <div
                className="protected-shell-header fixed inset-x-0 top-0 z-50 bg-surface shadow-sm"
                role="status"
                aria-label="กำลังโหลดแถบนำทาง"
            >
                <div className="mx-auto flex h-[var(--navbar-height)] max-w-7xl items-center justify-between gap-4 border-b border-subtle px-4">
                    <Skeleton className="h-10 w-28 shrink-0 rounded-full lg:h-11 lg:w-44" />
                    {"label" in route && (
                        <span className="text-sm leading-tight font-semibold text-emerald-950 lg:hidden">
                            {route.label}
                        </span>
                    )}
                    <Skeleton className="size-9 shrink-0 rounded-full lg:hidden" />
                    <div className="hidden items-center gap-3 lg:flex">
                        <Skeleton className="h-10 w-28 rounded-full" />
                        <Skeleton className="h-10 w-28 rounded-full" />
                        <Skeleton className="h-10 w-10 rounded-full" />
                    </div>
                </div>
            </div>
            {route.mode === "root" && (
                <div className="mobile-bottom-nav flex items-center justify-center lg:hidden" aria-hidden="true">
                    <Skeleton className="h-8 w-2/3 rounded-full" />
                </div>
            )}
        </>
    );
}
