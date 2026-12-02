import { useId, useRef, type ReactElement } from "react";
import { Search, X } from "lucide-react";

interface SearchInputProps {
    query: string;
    onQueryChange: (value: string) => void;
    isSearching: boolean;
    canSearchNationalId?: boolean;
}

export function SearchInput({
    query,
    onQueryChange,
    isSearching,
    canSearchNationalId = false,
}: SearchInputProps): ReactElement {
    const inputId = useId();
    const inputRef = useRef<HTMLInputElement>(null);
    const placeholder = canSearchNationalId
        ? "พิมพ์ชื่อ, นามสกุล, รหัสนักเรียน หรือเลขบัตรประชาชน..."
        : "พิมพ์ชื่อ, นามสกุล หรือรหัสนักเรียน...";

    return (
        <div className="mb-5">
            <label htmlFor={inputId} className="mb-2 block break-words text-sm text-body lg:sr-only">
                {placeholder}
            </label>
            <div className="group relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
                    <Search
                        className="h-5 w-5 text-muted-on-tint transition-colors group-focus-within:text-emerald-500"
                        aria-hidden="true"
                    />
                </div>
                <input
                    id={inputId}
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => onQueryChange(e.target.value)}
                    placeholder={placeholder}
                    maxLength={100}
                    autoComplete="off"
                    className="min-h-12 w-full min-w-0 rounded-xl border border-control bg-surface/60 py-3.5 pl-12 pr-14 text-base lg:text-sm text-heading shadow-sm outline-none transition-base hover:border-focus hover:shadow-md focus:border-focus focus:ring-2 focus:ring-focus placeholder:text-muted-on-tint max-lg:placeholder:text-transparent!"
                />
                {isSearching ? (
                    <div
                        className="absolute right-4 top-1/2 -translate-y-1/2"
                        role="status"
                        aria-live="polite"
                        aria-label="กำลังค้นหา"
                    >
                        <div
                            className="h-5 w-5 motion-safe:animate-spin rounded-full border-2 border-emerald-100 border-b-emerald-500"
                            aria-hidden="true"
                        />
                    </div>
                ) : (
                    query && (
                        <button
                            type="button"
                            onClick={() => {
                                inputRef.current?.focus();
                                onQueryChange("");
                            }}
                            className="absolute right-2 top-1/2 inline-flex size-11 lg:size-10 -translate-y-1/2 items-center justify-center rounded-full text-muted-on-tint transition-base hover:bg-emerald-50 hover:text-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                        >
                            <span className="sr-only">ล้างคำค้นหา</span>
                            <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                    )
                )}
            </div>
        </div>
    );
}
