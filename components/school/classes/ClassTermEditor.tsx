"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { SchoolClassItem } from "@/types/school-setup.types";
import { BulkClassAdder, ClassGroupList, SingleClassAdder } from "./components";
import { useClassList } from "./useClassList";

interface ClassTermEditorProps {
    classes: SchoolClassItem[];
    academicYearId?: string;
    readOnly: boolean;
    onUpdate: (classes: SchoolClassItem[]) => void;
}

/**
 * Everything here belongs to one term. The parent keys it by term, so row
 * save states, "just added" marks and bulk results reset on a term switch.
 */
export function ClassTermEditor({
    classes: termClasses,
    academicYearId,
    readOnly,
    onUpdate,
}: ClassTermEditorProps) {
    const {
        classes,
        errorMsg,
        recentlyAddedIds,
        reveal,
        single,
        bulk,
        handleRemove,
        handleUpdateStudentCount,
    } = useClassList({
        initialClasses: termClasses,
        academicYearId,
        onUpdate,
    });

    const [pendingDelete, setPendingDelete] = useState<{
        id: string;
        name: string;
    } | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    async function handleConfirmRemove(): Promise<void> {
        if (!pendingDelete) return;
        setIsDeleting(true);
        await handleRemove(pendingDelete.id, pendingDelete.name);
        setIsDeleting(false);
        setPendingDelete(null);
    }

    return (
        <>
            {!readOnly && <SingleClassAdder {...single} />}

            {!readOnly && <BulkClassAdder {...bulk} />}

            <div className="space-y-2">
                {errorMsg && (
                    <p
                        role="alert"
                        className="text-sm text-red-500 font-medium"
                    >
                        {errorMsg}
                    </p>
                )}

                <ClassGroupList
                    classes={classes}
                    readOnly={readOnly}
                    termKey={academicYearId}
                    recentlyAddedIds={recentlyAddedIds}
                    reveal={reveal}
                    onRemove={(id, name) => setPendingDelete({ id, name })}
                    onStudentCountChange={handleUpdateStudentCount}
                />
            </div>

            <ConfirmDialog
                isOpen={!!pendingDelete}
                title="ลบห้องเรียน"
                message={`ต้องการลบห้อง "${pendingDelete?.name}" ใช่หรือไม่? หากห้องนี้มีข้อมูลเทอมก่อนหน้า ระบบจะเก็บห้องเข้าคลังแทนการลบ`}
                confirmLabel="ยืนยันลบ"
                isLoading={isDeleting}
                onConfirm={handleConfirmRemove}
                onCancel={() => setPendingDelete(null)}
            />
        </>
    );
}
