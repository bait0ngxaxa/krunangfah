import type { ReactElement } from "react";
import { EditConflictNotice } from "@/components/activity/EditConflictNotice";
import { formatScheduledDate } from "@/lib/utils/scheduled-date";
import type { ScheduledDateEditor } from "./useScheduledDateEditor";

/** Shows the date saved elsewhere and asks the teacher which one to use. */
export function ScheduleConflictNotice({
    editor,
}: {
    editor: ScheduledDateEditor;
}): ReactElement | null {
    if (!editor.conflict) return null;
    const { scheduledDate } = editor.conflict;

    return (
        <EditConflictNotice
            onKeepDraft={editor.keepDraft}
            onUseLatest={editor.acceptLatest}
            keepDraftLabel="ใช้วันที่ของฉันต่อ"
            useLatestLabel="ใช้วันที่ล่าสุดในระบบ"
        >
            <p className="font-bold">วันนัดหมายล่าสุดในระบบ</p>
            <p>
                {scheduledDate
                    ? formatScheduledDate(scheduledDate, {
                          month: "long",
                          day: "numeric",
                          year: "numeric",
                      })
                    : "วันนัดหมายเดิมถูกล้างแล้ว"}
            </p>
        </EditConflictNotice>
    );
}
