"use client";

import { useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { normalizeClassName } from "@/lib/utils/class-normalizer";
import type { SchoolClassItem } from "@/types/school-setup.types";
import { classifyClassName, previewBulkAdd } from "./bulk-class-plan";
import type { ArchivedClassNames } from "./useArchivedClassNames";
import { BulkClassAdder, ClassGroupList, SingleClassAdder } from "./components";
import { useClassList } from "./useClassList";

interface ClassTermEditorProps {
    classes: SchoolClassItem[];
    academicYearId?: string;
    readOnly: boolean;
    archived: ArchivedClassNames;
    targetTermLabel?: string;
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
    archived,
    targetTermLabel,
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
        archivedNames: archived.names,
        onUpdate,
        onClassesActivated: archived.markActive,
        onClassArchived: archived.markArchived,
    });
    const existingNames = useMemo(
        () => new Set(classes.map((schoolClass) => schoolClass.name)),
        [classes],
    );
    const typedName = single.inputValue.trim();
    const singleNameStatus = typedName
        ? classifyClassName(
              normalizeClassName(typedName),
              existingNames,
              archived.names,
          )
        : null;
    const bulkPreview = previewBulkAdd(
        bulk.bulkGrade,
        bulk.bulkCount,
        existingNames,
        archived.names,
    );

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
            {!readOnly && (
                <SingleClassAdder
                    {...single}
                    nameStatus={singleNameStatus}
                    archiveCheck={archived.status}
                />
            )}

            {!readOnly && (
                <BulkClassAdder
                    {...bulk}
                    preview={bulkPreview}
                    archiveCheck={archived.status}
                    targetTermLabel={targetTermLabel}
                />
            )}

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
