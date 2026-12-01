"use client";

import { useOptimistic, type ReactElement } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { TrendMode } from "@/lib/actions/analytics/types";
import { useAnalyticsNavigation } from "../AnalyticsNavigationProvider";
import { buildTrendModeUrl } from "../filter-state";

const OPTIONS: ReadonlyArray<{ mode: TrendMode; label: string }> = [
    { mode: "selected-year", label: "ปีที่เลือก" },
    { mode: "history", label: "ย้อนหลัง 3 ปี" },
];

const PILL_BASE =
    "inline-flex min-h-11 items-center rounded-full border px-3.5 py-1.5 text-xs font-bold shadow-xs transition-base duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-200";
const PILL_ACTIVE = "bg-slate-800 text-white border-slate-700 ring-1 ring-slate-600";
const PILL_INACTIVE =
    "bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:border-slate-300";

/** Switches only the trend chart; every other URL param is kept. */
export function TrendModeToggle({ mode }: { mode: TrendMode }): ReactElement {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const [isPending, startTransition] = useAnalyticsNavigation();
    const [optimisticMode, setOptimisticMode] = useOptimistic(mode);

    function select(next: TrendMode): void {
        if (isPending || next === optimisticMode) return;
        const url = buildTrendModeUrl(pathname, searchParams?.toString() ?? "", next);
        startTransition(() => {
            setOptimisticMode(next);
            router.push(url, { scroll: false });
        });
    }

    return (
        <div
            className="relative flex flex-wrap justify-center gap-2 max-lg:[&_button]:min-h-11"
            role="group"
            aria-label="ช่วงเวลาของกราฟแนวโน้ม"
        >
            {OPTIONS.map((option) => {
                const isActive = optimisticMode === option.mode;
                return (
                    <button
                        key={option.mode}
                        type="button"
                        aria-pressed={isActive}
                        disabled={isPending}
                        onClick={() => select(option.mode)}
                        className={`${PILL_BASE} ${isActive ? PILL_ACTIVE : PILL_INACTIVE}`}
                    >
                        {option.label}
                    </button>
                );
            })}
        </div>
    );
}
