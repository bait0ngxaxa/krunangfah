import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from "react";
import { AlertTriangle } from "lucide-react";
import { MAX_LIST_HEIGHT, MAX_VISIBLE_RESULTS } from "./constants";
import { StudentResultItem } from "./StudentResultItem";
import type { Student } from "./types";

interface SearchResultsListProps {
    results: Student[];
    onStudentClick: (id: string) => void;
    canViewNationalId?: boolean;
}

export function SearchResultsList({
    results,
    onStudentClick,
    canViewNationalId = false,
}: SearchResultsListProps): ReactElement | null {
    const panelRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const [showFade, setShowFade] = useState(false);
    const isScrollable = results.length > MAX_VISIBLE_RESULTS;

    useEffect(() => {
        const panel = panelRef.current;
        const list = listRef.current;
        if (!isScrollable || !panel || !list) return;

        const updateFade = (): void => {
            setShowFade(panel.scrollHeight - panel.clientHeight - panel.scrollTop > 8);
        };
        const frame = requestAnimationFrame(updateFade);
        panel.addEventListener("scroll", updateFade, { passive: true });

        // The list can grow while the bounded panel keeps the same size.
        const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(updateFade);
        observer?.observe(panel);
        observer?.observe(list);

        return () => {
            cancelAnimationFrame(frame);
            observer?.disconnect();
            panel.removeEventListener("scroll", updateFade);
        };
    }, [isScrollable]);

    if (results.length === 0) return null;

    return (
        <div className="space-y-3">
            {/* Limit Indicator */}
            {results.length === 50 && (
                <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-3.5 flex items-start gap-3">
                    <AlertTriangle
                        className="w-5 h-5 text-amber-500 mt-0.5 shrink-0"
                        aria-hidden="true"
                    />
                    <div className="flex-1">
                        <p className="text-sm font-bold text-amber-700">
                            แสดง 50 รายการแรก
                        </p>
                        <p className="text-xs text-amber-600 mt-0.5">
                            พิมพ์ชื่อให้ชัดเจนขึ้นเพื่อค้นหาที่แม่นยำยิ่งขึ้น
                        </p>
                    </div>
                </div>
            )}

            {/* Results Header */}
            <div
                className="flex flex-wrap items-center justify-between gap-x-2 px-1"
                role="status"
                aria-live="polite"
                aria-atomic="true"
            >
                <span className="text-xs text-muted-on-tint font-medium">
                    ผลการค้นหา
                </span>
                <span className="text-xs text-emerald-600 font-bold bg-emerald-50 px-2.5 py-0.5 rounded-full">
                    พบ {results.length} รายการ
                </span>
            </div>

            {/* Results List */}
            <div className="bg-surface/60 rounded-2xl border border-emerald-100/60 ring-1 ring-emerald-50 overflow-hidden shadow-sm">
                <div className="relative">
                    <div
                        ref={panelRef}
                        className={isScrollable ? "lg:max-h-(--search-results-height) lg:overflow-y-auto" : undefined}
                        style={
                            isScrollable
                                ? ({ "--search-results-height": `${MAX_LIST_HEIGHT}px` } as CSSProperties)
                                : undefined
                        }
                    >
                        <div
                            ref={listRef}
                            className="divide-y divide-subtle/80"
                            role="list"
                        >
                            {results.map((student) => (
                                <div key={student.id} role="listitem">
                                    <StudentResultItem
                                        student={student}
                                        onClick={onStudentClick}
                                        canViewNationalId={canViewNationalId}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Scroll fade indicator */}
                    {isScrollable && showFade && (
                        <div
                            className="absolute bottom-0 left-0 right-0 hidden h-12 lg:block bg-linear-to-b from-transparent to-surface pointer-events-none"
                            aria-hidden="true"
                        />
                    )}
                </div>
            </div>
        </div>
    );
}
