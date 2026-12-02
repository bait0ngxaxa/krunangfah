"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import { Button, ButtonSpinner } from "@/components/ui/Button";
import type { SystemEntityFilter } from "./types";

interface SystemSearchControlsProps {
    query: string;
    entityType: SystemEntityFilter;
    isPending: boolean;
    busy: boolean;
    onQueryChange: (query: string) => void;
    onEntityTypeChange: (entityType: SystemEntityFilter) => void;
    onSearch: () => void;
}

const ENTITY_OPTIONS: Array<{ value: SystemEntityFilter; label: string }> = [
    { value: "all", label: "ทั้งหมด" },
    { value: "school", label: "โรงเรียน" },
    { value: "staff", label: "บุคลากร" },
    { value: "student", label: "นักเรียน" },
];

export function SystemSearchControls({
    query,
    entityType,
    isPending,
    busy,
    onQueryChange,
    onEntityTypeChange,
    onSearch,
}: SystemSearchControlsProps) {
    const searchHintId = "system-search-hint";

    return (
        <form
            className="rounded-2xl border border-emerald-100 bg-surface p-4 shadow-sm sm:p-5"
            onSubmit={(event) => {
                event.preventDefault();
                onSearch();
            }}
        >
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px_auto] lg:items-end">
                <label className="min-w-0">
                    <span className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-heading">
                        <Search className="h-4 w-4 text-emerald-600" />
                        ค้นหาข้อมูล
                    </span>
                    <input
                        type="search"
                        value={query}
                        onChange={(event) => onQueryChange(event.target.value)}
                        placeholder="ชื่อโรงเรียน ชื่อบุคลากร อีเมล ชื่อนักเรียน รหัสนักเรียน..."
                        aria-describedby={searchHintId}
                        className="w-full rounded-xl border border-control bg-surface px-4 py-3 text-sm font-medium text-heading outline-none transition-base placeholder:text-muted-on-tint hover:border-focus focus:border-focus focus:ring-2 focus:ring-focus"
                    />
                </label>

                <fieldset className="min-w-0">
                    <legend className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-heading">
                        <SlidersHorizontal className="h-4 w-4 text-emerald-600" />
                        ประเภท
                    </legend>
                    <div className="grid grid-cols-2 gap-2">
                        {ENTITY_OPTIONS.map((option) => (
                            <label key={option.value} className="min-w-0">
                                <input
                                    type="radio"
                                    name="system-entity-type"
                                    value={option.value}
                                    checked={entityType === option.value}
                                    onChange={() => onEntityTypeChange(option.value)}
                                    className="peer sr-only"
                                />
                                <span className="flex min-h-11 items-center justify-center rounded-xl border border-control bg-surface px-3 text-center text-sm font-semibold text-body transition-base hover:border-focus hover:bg-selection peer-checked:border-focus peer-checked:bg-selection peer-checked:text-accent peer-focus-visible:ring-2 peer-focus-visible:ring-focus">
                                    {option.label}
                                </span>
                            </label>
                        ))}
                    </div>
                </fieldset>

                <Button
                    type="submit"
                    variant="primary"
                    disabled={isPending}
                    aria-busy={busy}
                    className="min-h-11 w-full lg:w-auto lg:self-end"
                >
                    {busy ? <ButtonSpinner /> : <Search className="h-4 w-4" aria-hidden="true" />}
                    {busy ? "กำลังค้นหา" : "ค้นหา"}
                </Button>
            </div>
            <p id={searchHintId} className="mt-3 text-xs leading-5 text-body">
                พิมพ์อย่างน้อย 2 ตัวอักษร ระบบจะค้นหาเฉพาะเมื่อกดค้นหา
            </p>
        </form>
    );
}
