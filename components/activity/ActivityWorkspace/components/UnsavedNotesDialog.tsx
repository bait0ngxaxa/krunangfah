import { useId, type ReactElement } from "react";
import { Button } from "@/components/ui/Button";
import { CareDialog } from "@/components/ui/CareDialog";

interface UnsavedNotesDialogProps {
    /** False when the draft is blank, which the server does not accept. */
    canSave: boolean;
    onReturn: () => void;
    onDiscard: () => void;
    onSave: () => void;
}

export function UnsavedNotesDialog({
    canSave,
    onReturn,
    onDiscard,
    onSave,
}: UnsavedNotesDialogProps): ReactElement {
    const titleId = useId();
    const descriptionId = useId();

    return (
        <CareDialog
            className="care-dialog-sheet m-auto max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-x-hidden overflow-y-auto rounded-2xl border border-surface/60 bg-surface/95 shadow-dialog duration-200 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95"
            role="alertdialog"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            onDismiss={onReturn}
            dismissOnBackdrop
        >
            <div className="px-6 py-5">
                <h3 id={titleId} className="text-base font-bold text-heading">
                    มีบันทึกที่ยังไม่ได้บันทึก
                </h3>
                <p id={descriptionId} className="mt-1 text-sm text-body">
                    {canSave
                        ? "ต้องการบันทึกข้อความก่อนจบกิจกรรมหรือไม่"
                        : "บันทึกของครูว่างอยู่จึงบันทึกไม่ได้ กลับไปพิมพ์ข้อความ หรือทิ้งการแก้ไขแล้วจบกิจกรรม"}
                </p>
                <div className="mt-5 flex flex-col gap-3">
                    <Button type="button" onClick={onReturn} fullWidth>
                        กลับไปแก้ไข
                    </Button>
                    <Button type="button" variant="danger" onClick={onDiscard} fullWidth>
                        ทิ้งข้อความและจบกิจกรรม
                    </Button>
                    {canSave && (
                        <Button type="button" variant="primary" onClick={onSave} fullWidth>
                            บันทึกและจบกิจกรรม
                        </Button>
                    )}
                </div>
            </div>
        </CareDialog>
    );
}
