import { ChevronLeft, ChevronRight } from "lucide-react";

const PAGE_BUTTON_CLASS =
    "ui-button ui-button--secondary inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors";

interface PaginationControlsProps {
    currentPage: number;
    totalPages: number;
    onPrevious: () => void;
    onNext: () => void;
    className?: string;
}

export function PaginationControls({
    currentPage,
    totalPages,
    onPrevious,
    onNext,
    className,
}: PaginationControlsProps) {
    return (
        <div className={className}>
            <button
                type="button"
                onClick={onPrevious}
                disabled={currentPage <= 1}
                className={PAGE_BUTTON_CLASS}
            >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                ก่อนหน้า
            </button>
            <span className="text-xs font-bold text-body px-1.5">
                {currentPage} / {totalPages}
            </span>
            <button
                type="button"
                onClick={onNext}
                disabled={currentPage >= totalPages}
                className={PAGE_BUTTON_CLASS}
            >
                ถัดไป
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
        </div>
    );
}
