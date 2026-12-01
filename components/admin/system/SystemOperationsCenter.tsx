"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type ReactElement } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { searchSystemAdminEntities } from "@/lib/actions/system-admin.actions";
import type {
    SystemEntityResult,
    SystemSearchResult,
} from "@/lib/actions/system-admin/types";
import type { QueryResult } from "@/lib/actions/query-result";
import { Button } from "@/components/ui/Button";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { SystemDetailPanel } from "./SystemDetailPanel";
import { SystemEventPanel } from "./SystemEventPanel";
import { SystemResultList } from "./SystemResultList";
import { SystemSearchControls } from "./SystemSearchControls";
import {
    EMPTY_SYSTEM_RESULTS,
    flattenSystemResults,
    type SystemEntityFilter,
} from "./types";

export function SystemOperationsCenter(): ReactElement {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const initialQuery = searchParams.get("q") ?? "";
    const initialEntityType = getEntityFilter(searchParams.get("entityType"));
    const [previousSearch, setPreviousSearch] = useState({ query: initialQuery, entityType: initialEntityType });
    const [query, setQuery] = useState(initialQuery);
    const [entityType, setEntityType] =
        useState<SystemEntityFilter>(initialEntityType);
    const [results, setResults] = useState(EMPTY_SYSTEM_RESULTS);
    const [selected, setSelected] = useState<SystemEntityResult | null>(null);
    const [hasSearched, setHasSearched] = useState(false);
    const [searchError, setSearchError] = useState<{
        requestId: string;
        message?: string;
    } | null>(null);
    const [isPending, startTransition] = useTransition();
    const resultsSection = useRef<HTMLElement>(null);
    const detailSection = useRef<HTMLDivElement>(null);
    const flatResults = useMemo(() => flattenSystemResults(results), [results]);

    if (previousSearch.query !== initialQuery || previousSearch.entityType !== initialEntityType) {
        setPreviousSearch({ query: initialQuery, entityType: initialEntityType });
        setQuery(initialQuery);
        setEntityType(initialEntityType);
        setSelected(null);
        setResults(EMPTY_SYSTEM_RESULTS);
        setHasSearched(false);
        setSearchError(null);
    }

    const isCurrentSearch = useCallback((): boolean => {
        const url = new URL(window.location.href);
        return url.pathname === pathname &&
            (url.searchParams.get("q") ?? "") === initialQuery &&
            getEntityFilter(url.searchParams.get("entityType")) === initialEntityType;
    }, [initialEntityType, initialQuery, pathname]);

    const replaceSearchParams = useCallback(
        (nextQuery: string, nextEntityType: SystemEntityFilter) => {
            const params = new URLSearchParams(searchParams.toString());
            const trimmedQuery = nextQuery.trim();
            if (trimmedQuery.length > 0) {
                params.set("q", trimmedQuery);
            } else {
                params.delete("q");
            }
            if (nextEntityType === "all") {
                params.delete("entityType");
            } else {
                params.set("entityType", nextEntityType);
            }
            router.replace(`${pathname}?${params.toString()}`, { scroll: false });
        },
        [pathname, router, searchParams],
    );

    const searchWithState = useCallback(
        (
            nextQuery: string,
            nextEntityType: SystemEntityFilter,
        ): Promise<QueryResult<SystemSearchResult>> => {
            const trimmedQuery = nextQuery.trim();
            if (trimmedQuery.length < 2) {
                return Promise.resolve({
                    status: "empty",
                    data: EMPTY_SYSTEM_RESULTS,
                });
            }
            return searchSystemAdminEntities({
                query: trimmedQuery,
                entityType: nextEntityType,
            });
        },
        [],
    );

    const loadCommittedResults = useCallback(async (isCurrent: () => boolean): Promise<void> => {
        const result = await searchWithState(initialQuery, initialEntityType);
        if (!isCurrent() || !isCurrentSearch()) return;
        setSelected(null);
        if (result.status === "transient_error") {
            setSearchError({ requestId: result.requestId, message: result.message });
            setHasSearched(true);
            return;
        }
        setSearchError(null);
        if (result.status === "forbidden" || result.status === "not_found") {
            setResults(EMPTY_SYSTEM_RESULTS);
            setHasSearched(false);
            toast.error(result.message ?? "ไม่มีสิทธิ์ค้นหาข้อมูลระบบ");
            return;
        }
        setResults(result.data);
        setHasSearched(true);
    }, [initialEntityType, initialQuery, isCurrentSearch, searchWithState]);

    const runSearch = (): void => {
        const trimmedQuery = query.trim();
        if (trimmedQuery.length < 2) {
            toast.info("พิมพ์คำค้นอย่างน้อย 2 ตัวอักษร");
            return;
        }

        startTransition(() => {
            if (trimmedQuery !== initialQuery || entityType !== initialEntityType) {
                replaceSearchParams(trimmedQuery, entityType);
                return;
            }
            return loadCommittedResults(() => true);
        });
    };

    const refreshSearch = useCallback(async () => {
        const result = await searchWithState(initialQuery, initialEntityType);
        if (!isCurrentSearch()) return EMPTY_SYSTEM_RESULTS;
        if (result.status === "transient_error") {
            setSearchError({
                requestId: result.requestId,
                message: result.message,
            });
            return results;
        }
        if (
            result.status === "forbidden" ||
            result.status === "not_found"
        ) {
            toast.error(result.message ?? "ไม่มีสิทธิ์ค้นหาข้อมูลระบบ");
            return results;
        }
        setSearchError(null);
        setResults(result.data);
        setHasSearched(initialQuery.trim().length >= 2);
        return result.data;
    }, [initialEntityType, initialQuery, isCurrentSearch, results, searchWithState]);

    const selectResult = (entity: SystemEntityResult): void => {
        setSelected(entity);
        if (window.matchMedia("(width < 80rem)").matches) {
            window.requestAnimationFrame(() => detailSection.current?.focus());
        }
    };

    const returnToResults = (): void => {
        const section = resultsSection.current;
        if (!section) return;
        (section.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') ?? section).focus();
    };

    const handleEntityUpdated = (entity: SystemEntityResult) => {
        setSelected(entity);
        setResults((current) => ({
            schools: entity.type === "school"
                ? current.schools.map((item) =>
                      item.id === entity.id ? entity : item,
                  )
                : current.schools,
            staffs: entity.type === "staff"
                ? current.staffs.map((item) =>
                      item.id === entity.id ? entity : item,
                  )
                : current.staffs,
            students: entity.type === "student"
                ? current.students.map((item) =>
                      item.id === entity.id ? entity : item,
                  )
                : current.students,
        }));
    };

    const handleEntityRemoved = (entity: SystemEntityResult) => {
        setSelected(null);
        setResults((current) => ({
            schools: current.schools.filter((item) => item.id !== entity.id),
            staffs: current.staffs.filter((item) => item.id !== entity.id),
            students: current.students.filter((item) => item.id !== entity.id),
        }));
    };

    useEffect(() => {
        if (initialQuery.trim().length < 2) return;
        let current = true;
        startTransition(() => loadCommittedResults(() => current));
        return () => { current = false; };
    }, [initialQuery, loadCommittedResults]);

    return (
        <div className="space-y-5">
            <SystemSearchControls
                query={query}
                entityType={entityType}
                isPending={isPending}
                onQueryChange={setQuery}
                onEntityTypeChange={setEntityType}
                onSearch={runSearch}
            />

            <div className="grid gap-5 xl:grid-cols-[minmax(320px,390px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(340px,420px)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-5 xl:sticky xl:top-5 xl:self-start">
                    <section
                        ref={resultsSection}
                        tabIndex={-1}
                        className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm focus-visible:outline-2"
                        aria-labelledby="system-results-heading"
                    >
                        <div className="mb-4 flex items-center justify-between gap-3">
                            <div>
                                <h2
                                    id="system-results-heading"
                                    className="text-base font-semibold text-gray-950"
                                >
                                    ผลการค้นหา
                                </h2>
                                <p className="mt-0.5 text-xs leading-5 text-gray-600">
                                    เลือกรายการเพื่อเปิดรายละเอียด<span className="hidden xl:inline">ด้านขวา</span>
                                </p>
                            </div>
                            {hasSearched ? (
                                <span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold tabular-nums text-emerald-800">
                                    {flatResults.length} รายการ
                                </span>
                            ) : null}
                        </div>
                        {searchError ? (
                            <QueryErrorState
                                requestId={searchError.requestId}
                                message={searchError.message}
                                onRetry={runSearch}
                            />
                        ) : (
                            <SystemResultList
                                results={flatResults}
                                selectedId={selected?.id ?? null}
                                hasSearched={hasSearched}
                                isPending={isPending}
                                onSelect={selectResult}
                            />
                        )}
                    </section>
                    <SystemEventPanel />
                </div>
                <div ref={detailSection} tabIndex={-1} className="min-w-0 focus-visible:outline-2" role="region" aria-label="รายละเอียดผลการค้นหา">
                    {selected && (
                        <Button type="button" variant="secondary" className="mb-3 min-h-11 xl:hidden" onClick={returnToResults}>
                            กลับไปที่ผลการค้นหา
                        </Button>
                    )}
                    <SystemDetailPanel
                        entity={selected}
                        onEntityUpdated={handleEntityUpdated}
                        onEntityRemoved={handleEntityRemoved}
                        onRefreshSearch={refreshSearch}
                    />
                </div>
            </div>
        </div>
    );
}

function getEntityFilter(value: string | null): SystemEntityFilter {
    if (value === "user" || value === "teacher") return "staff";
    if (value === "school" || value === "staff" || value === "student") {
        return value;
    }
    return "all";
}
