"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";

interface QueryPaginationProps {
    page: number;
    totalPages: number;
    pageParam: string;
    compactOnMobile?: boolean;
    disabled?: boolean;
}

export function QueryPagination({
    page,
    totalPages,
    pageParam,
    compactOnMobile = false,
    disabled = false,
}: QueryPaginationProps) {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();

    if (totalPages <= 1) {
        return null;
    }

    const goToPage = (nextPage: number): void => {
        if (disabled || nextPage < 1 || nextPage > totalPages || nextPage === page) {
            return;
        }

        const params = new URLSearchParams(searchParams.toString());
        if (nextPage === 1) {
            params.delete(pageParam);
        } else {
            params.set(pageParam, nextPage.toString());
        }

        const query = params.toString();
        router.replace(query.length > 0 ? `${pathname}?${query}` : pathname, {
            scroll: false,
        });
    };

    return (
        <nav
            className={`mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 ${compactOnMobile ? "max-sm:px-3" : ""}`}
            aria-label="การแบ่งหน้า"
        >
            <div className="text-sm font-medium text-gray-600" aria-live="polite">
                หน้า {page} จาก {totalPages}
            </div>
            <div className={`flex items-center gap-2 ${compactOnMobile ? "max-sm:flex-wrap" : ""}`}>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className={compactOnMobile ? "max-lg:min-h-11" : undefined}
                    disabled={disabled || page <= 1}
                    onClick={() => goToPage(page - 1)}
                >
                    ก่อนหน้า
                </Button>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className={compactOnMobile ? "max-lg:min-h-11" : undefined}
                    disabled={disabled || page >= totalPages}
                    onClick={() => goToPage(page + 1)}
                >
                    ถัดไป
                </Button>
            </div>
        </nav>
    );
}
