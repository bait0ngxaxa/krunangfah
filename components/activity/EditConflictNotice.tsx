import type { ReactElement, ReactNode, Ref } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";

interface EditConflictNoticeProps {
    /** The latest saved data, shown so the teacher can compare before choosing. */
    children: ReactNode;
    onKeepDraft: () => void;
    onUseLatest?: () => void;
    keepDraftLabel?: string;
    useLatestLabel?: string;
    /** Lets a blocked action move focus here. */
    ref?: Ref<HTMLDivElement>;
}

export function EditConflictNotice({
    children,
    onKeepDraft,
    onUseLatest,
    keepDraftLabel = "ใช้ข้อความของฉันต่อ",
    useLatestLabel = "ทิ้งข้อความของฉันและใช้ข้อมูลล่าสุด",
    ref,
}: EditConflictNoticeProps): ReactElement {
    return (
        <div
            ref={ref}
            tabIndex={-1}
            role="alert"
            className="my-4 rounded-xl border border-danger bg-danger-soft p-4 text-sm text-danger"
        >
            <p className="flex items-start gap-2 font-medium">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                {ERROR_MESSAGES.activity.staleData}
            </p>
            <div className="mt-3 max-h-48 overflow-y-auto rounded-lg border border-subtle bg-surface p-3 text-body [overflow-wrap:anywhere]">
                {children}
            </div>
            <div className="mt-3 flex flex-wrap gap-3">
                <Button type="button" onClick={onKeepDraft} className="flex-1">
                    {keepDraftLabel}
                </Button>
                {onUseLatest && (
                    <Button type="button" onClick={onUseLatest} className="flex-1">
                        {useLatestLabel}
                    </Button>
                )}
            </div>
        </div>
    );
}
