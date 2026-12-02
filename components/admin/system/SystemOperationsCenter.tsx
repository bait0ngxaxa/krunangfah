"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type ReactElement } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { searchSystemAdminEntities } from "@/lib/actions/system-admin.actions";
import type {
    SystemEntityResult,
} from "@/lib/actions/system-admin/types";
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
    const [scope, setScope] = useState({ pathname, query: initialQuery, entityType: initialEntityType });
    const [query, setQuery] = useState(initialQuery);
    const [entityType, setEntityType] =
        useState<SystemEntityFilter>(initialEntityType);
    const [results, setResults] = useState(EMPTY_SYSTEM_RESULTS);
    const [selection, setSelection] = useState<{ generation: number; entity: SystemEntityResult } | null>(null);
    const [hasSearched, setHasSearched] = useState(false);
    const [searchError, setSearchError] = useState<{
        requestId?: string;
        message?: string;
    } | null>(null);
    const [isPending, startTransition] = useTransition();
    const [searchingScope, setSearchingScope] = useState<typeof scope | null>(null);
    const [retryingScope, setRetryingScope] = useState<typeof scope | null>(null);
    const retryInFlight = useRef<typeof scope | null>(null);
    const isRetrying = retryingScope === scope;
    const searchUnavailable = isPending || isRetrying;
    const resultsSection = useRef<HTMLElement>(null);
    const detailSection = useRef<HTMLDivElement>(null);
    const committedScope = useRef<typeof scope | null>(null);
    const latestRequest = useRef(0);
    const selectionGeneration = useRef(0);
    const selected = selection?.entity ?? null;
    const flatResults = useMemo(() => flattenSystemResults(results), [results]);

    if (scope.pathname !== pathname || scope.query !== initialQuery || scope.entityType !== initialEntityType) {
        setScope({ pathname, query: initialQuery, entityType: initialEntityType });
        setQuery(initialQuery);
        setEntityType(initialEntityType);
        setSelection(null);
        setResults(EMPTY_SYSTEM_RESULTS);
        setHasSearched(false);
        setSearchError(null);
        setSearchingScope(null);
        setRetryingScope(null);
    }

    useLayoutEffect(() => {
        committedScope.current = scope;
        return () => {
            committedScope.current = null;
            if (retryInFlight.current === scope) retryInFlight.current = null;
        };
    }, [scope]);

    const isCurrentSearch = useCallback((): boolean => {
        if (committedScope.current !== scope) return false;
        const url = new URL(window.location.href);
        return url.pathname === pathname &&
            (url.searchParams.get("q") ?? "") === initialQuery &&
            getEntityFilter(url.searchParams.get("entityType")) === initialEntityType;
    }, [initialEntityType, initialQuery, pathname, scope]);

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

    const loadCommittedResults = useCallback(async (): Promise<void> => {
        if (!isCurrentSearch() || initialQuery.trim().length < 2) return;
        const request = ++latestRequest.current;
        const stillCurrent = (): boolean => request === latestRequest.current && isCurrentSearch();
        const result = await searchSystemAdminEntities({
            query: initialQuery.trim(),
            entityType: initialEntityType,
        }).catch(() => null);
        if (!stillCurrent()) return;
        if (!result) {
            setSearchError({});
            setHasSearched(true);
            return;
        }
        if (result.status === "transient_error") {
            setSearchError({ requestId: result.requestId, message: result.message });
            setHasSearched(true);
            return;
        }
        setSearchError(null);
        if (result.status === "forbidden" || result.status === "not_found") {
            setResults(EMPTY_SYSTEM_RESULTS);
            setSelection(null);
            setHasSearched(false);
            toast.error(result.message ?? "ไม่มีสิทธิ์ค้นหาข้อมูลระบบ");
            return;
        }
        setResults(result.data);
        const entities = flattenSystemResults(result.data);
        setSelection((current) => {
            if (!current) return null;
            const entity = entities.find((item) => sameEntity(item, current.entity));
            return entity ? { ...current, entity } : null;
        });
        setHasSearched(true);
    }, [initialEntityType, initialQuery, isCurrentSearch]);

    const runSearch = (): void => {
        if (isPending || retryInFlight.current === scope || !isCurrentSearch()) return;
        const trimmedQuery = query.trim();
        if (trimmedQuery.length < 2) {
            toast.info("พิมพ์คำค้นอย่างน้อย 2 ตัวอักษร");
            return;
        }

        setSearchingScope(scope);
        startTransition(() => {
            if (trimmedQuery !== initialQuery || entityType !== initialEntityType) {
                replaceSearchParams(trimmedQuery, entityType);
                return;
            }
            return loadCommittedResults();
        });
    };

    const retrySearch = async (): Promise<void> => {
        if (isPending || retryInFlight.current === scope || !isCurrentSearch()) return;
        retryInFlight.current = scope;
        setRetryingScope(scope);
        try {
            await loadCommittedResults();
        } finally {
            if (retryInFlight.current === scope) {
                retryInFlight.current = null;
                setRetryingScope(null);
            }
        }
    };

    const selectResult = (entity: SystemEntityResult): void => {
        if (!isCurrentSearch()) return;
        if (!selected || !sameEntity(selected, entity)) {
            setSelection({ entity, generation: ++selectionGeneration.current });
        }
        if (window.matchMedia("(width < 80rem)").matches) {
            window.requestAnimationFrame(() => detailSection.current?.focus());
        }
    };

    const returnToResults = (): void => {
        const section = resultsSection.current;
        if (!section) return;
        (section.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') ?? section).focus();
    };

    const handleEntityUpdated = (entity: SystemEntityResult): void => {
        if (!isCurrentSearch() || !selection || !sameEntity(selection.entity, entity)) return;
        // Only the initiating selection can take the mutation payload directly.
        // Search membership is always decided by the server query.
        setSelection((current) => current?.generation === selection.generation
            ? { ...current, entity }
            : current);
        void loadCommittedResults();
    };

    const handleEntityRemoved = (entity: SystemEntityResult): void => {
        if (!isCurrentSearch() || !selection || !sameEntity(selection.entity, entity)) return;
        setSelection((current) => current?.generation === selection.generation ? null : current);
        setResults((current) => ({
            schools: current.schools.filter((item) => !sameEntity(item, entity)),
            staffs: current.staffs.filter((item) => !sameEntity(item, entity)),
            students: current.students.filter((item) => !sameEntity(item, entity)),
        }));
        void loadCommittedResults();
    };

    useEffect(() => {
        if (initialQuery.trim().length < 2) return;
        startTransition(loadCommittedResults);
    }, [initialQuery, loadCommittedResults]);

    return (
        <div className="space-y-5">
            <SystemSearchControls
                query={query}
                entityType={entityType}
                isPending={searchUnavailable}
                busy={isPending && searchingScope === scope && !isRetrying}
                onQueryChange={setQuery}
                onEntityTypeChange={setEntityType}
                onSearch={runSearch}
            />

            <div className="grid gap-5 xl:grid-cols-[minmax(320px,390px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(340px,420px)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-5 xl:sticky xl:top-5 xl:self-start">
                    <section
                        ref={resultsSection}
                        tabIndex={-1}
                        className="rounded-2xl border border-emerald-100 bg-surface p-4 shadow-sm focus-visible:outline-2"
                        aria-labelledby="system-results-heading"
                    >
                        <div className="mb-4 flex items-center justify-between gap-3">
                            <div>
                                <h2
                                    id="system-results-heading"
                                    className="text-base font-semibold text-heading"
                                >
                                    ผลการค้นหา
                                </h2>
                                <p className="mt-0.5 text-xs leading-5 text-body">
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
                                onRetry={retrySearch}
                                isRetrying={isRetrying}
                                disabled={searchUnavailable}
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
                        key={selection?.generation}
                        entity={selected}
                        onEntityUpdated={handleEntityUpdated}
                        onEntityRemoved={handleEntityRemoved}
                        onRefreshSearch={loadCommittedResults}
                    />
                </div>
            </div>
        </div>
    );
}

function sameEntity(left: SystemEntityResult, right: SystemEntityResult): boolean {
    return left.type === right.type && left.id === right.id;
}

function getEntityFilter(value: string | null): SystemEntityFilter {
    if (value === "user" || value === "teacher") return "staff";
    if (value === "school" || value === "staff" || value === "student") {
        return value;
    }
    return "all";
}
