import { AlertTriangle } from "lucide-react";
import { type ReactElement } from "react";
import { CareDialog } from "@/components/ui/CareDialog";
import { Button, ButtonSpinner } from "@/components/ui/Button";
import { ImpactGrid } from "./ImpactGrid";
import {
    getManagedPreviewTitle,
    isPermanentDeleteEligible,
} from "./types";
import type { ManagedPreview, PendingDataManagementAction } from "./types";

export function ActionDialog({
    pendingAction,
    preview,
    reason,
    isPending,
    confirming = isPending,
    onReasonChange,
    onCancel,
    onConfirm,
}: {
    pendingAction: PendingDataManagementAction | null;
    preview: ManagedPreview | null;
    reason: string;
    isPending: boolean;
    confirming?: boolean;
    onReasonChange: (value: string) => void;
    onCancel: () => void;
    onConfirm: () => void;
}): ReactElement | null {
    if (
        !pendingAction ||
        !preview ||
        pendingAction.targetId !== preview.id ||
        pendingAction.targetType !== preview.type
    ) {
        return null;
    }

    const isDelete = pendingAction.action === "permanent-delete";
    const isEligible = !isDelete || isPermanentDeleteEligible(preview);
    const disabled =
        reason.trim().length < 3 ||
        isPending ||
        !isEligible ||
        !preview;
    const reasonLabel = isDelete
        ? "เหตุผลการลบถาวร"
        : "เหตุผลการจัดการข้อมูล";
    const reasonPlaceholder = isDelete
        ? "เช่น ลบข้อมูลซ้ำหรือข้อมูลผิดที่ยืนยันแล้ว"
        : "ระบุเหตุผลเพื่อให้ตรวจสอบย้อนหลังได้";
    const titleId = "data-management-action-title";
    const descriptionId = "data-management-action-description";
    const targetTitle = getManagedPreviewTitle(preview);
    const targetDetails =
        preview.type === "school"
            ? preview.province ?? "ไม่ระบุจังหวัด"
            : preview.school.name + " · " + preview.class + " · รหัส " + preview.studentId;

    return (
        <CareDialog
            className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl bg-surface p-4 shadow-xl sm:p-5"
            onDismiss={onCancel}
            dismissOnEscape={!isPending}
            role="alertdialog"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
        >
            <div className="flex items-start gap-3">
                <AlertTriangle
                    className={
                        isDelete
                            ? "h-6 w-6 text-red-600"
                            : "h-6 w-6 text-emerald-600"
                    }
                />
                <div>
                    <h2
                        id={titleId}
                        className="text-lg font-bold text-heading"
                    >
                        {pendingAction.title}
                    </h2>
                    <p id={descriptionId} className="mt-1 text-sm text-body">
                        {targetTitle} · {targetDetails}
                    </p>
                    <p className="mt-1 text-sm text-body">
                        ตรวจผลกระทบ ใส่เหตุผล แล้วกดยืนยัน
                    </p>
                </div>
            </div>
            {isDelete ? (
                <div className="mt-4 space-y-3">
                    <p className="text-sm font-semibold text-heading">
                        ผลกระทบล่าสุดจากฐานข้อมูล
                    </p>
                    <ImpactGrid impact={preview.impact} targetType={preview.type} />
                    <p className="rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-800">
                        การดำเนินการนี้จะลบข้อมูลและรายการที่เกี่ยวข้องออกจากฐานข้อมูลอย่างถาวร ไม่สามารถกู้คืนได้
                    </p>
                </div>
            ) : null}
            <label className="mt-4 block">
                <span className="text-sm font-bold text-heading">
                    {reasonLabel}
                </span>
                <textarea
                    value={reason}
                    required
                    maxLength={1000}
                    onChange={(event) => onReasonChange(event.target.value)}
                    placeholder={reasonPlaceholder}
                    className="mt-2 min-h-28 w-full resize-none rounded-xl border border-control p-3 text-base text-heading outline-none lg:text-sm transition-base placeholder:text-muted-on-tint hover:border-focus focus:border-focus focus:ring-2 focus:ring-focus"
                />
            </label>
            <div className="mt-4 flex flex-wrap justify-end gap-2 max-lg:[&_button]:min-h-11">
                <Button
                    type="button"
                    variant="secondary"
                    onClick={onCancel}
                    disabled={isPending}
                >
                    ยกเลิก
                </Button>
                <Button
                    type="button"
                    variant={isDelete ? "danger" : "primary"}
                    onClick={onConfirm}
                    disabled={disabled}
                    aria-busy={confirming}
                >
                    {confirming ? (
                        <ButtonSpinner />
                    ) : null}
                    {pendingAction.title}
                </Button>
            </div>
        </CareDialog>
    );
}
