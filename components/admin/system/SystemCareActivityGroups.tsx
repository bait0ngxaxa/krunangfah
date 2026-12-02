"use client";

import type { SystemActivityRecord } from "@/lib/actions/system-admin/types";
import { canGenerateActivitiesForAssessmentRound } from "@/lib/actions/activity/constants";
import {
    DeleteReasonBox,
    EmptyState,
    RecordRow,
} from "./SystemCareRecordViews";
import { getActivityStatusLabel } from "./labels";

export function SystemCareActivityGroups({
    records,
    assessmentRound,
    allowMutations,
    resetTarget,
    resetReason,
    isPending,
    onStartReset,
    onReasonChange,
    onCancelReset,
    onReset,
}: {
    records: SystemActivityRecord[];
    assessmentRound?: number;
    allowMutations: boolean;
    resetTarget: SystemActivityRecord | null;
    resetReason: string;
    isPending: boolean;
    onStartReset: (record: SystemActivityRecord) => void;
    onReasonChange: (value: string) => void;
    onCancelReset: () => void;
    onReset: () => void;
}) {
    const selectedAssessmentRound = assessmentRound ?? records[0]?.assessmentRound;
    const isTerminalAssessment =
        selectedAssessmentRound !== undefined &&
        !canGenerateActivitiesForAssessmentRound(selectedAssessmentRound);
    const legacyRecords = records.filter(
        (record) => !canGenerateActivitiesForAssessmentRound(record.assessmentRound),
    );
    const groups = groupActivities(
        records.filter((record) =>
            canGenerateActivitiesForAssessmentRound(record.assessmentRound),
        ),
    );

    if (isTerminalAssessment) {
        return <TerminalActivityNotice legacyCount={legacyRecords.length} />;
    }

    if (groups.length === 0) {
        return legacyRecords.length > 0 ? (
            <LegacyActivityNotice count={legacyRecords.length} />
        ) : (
            <EmptyState />
        );
    }

    return (
        <div className="space-y-3">
            {groups.map((group) => (
                <div
                    key={group.key}
                    className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3"
                >
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-gray-950">
                            {group.label}
                        </p>
                        <span className="rounded-full bg-surface px-2.5 py-1 text-xs font-medium tabular-nums text-emerald-700">
                            {group.records.length} กิจกรรม
                        </span>
                    </div>
                    <div className="space-y-2">
                        {group.records.map((record) => (
                            <RecordRow
                                key={record.id}
                                title={`กิจกรรมที่ ${record.activityNumber}`}
                                subtitle={`${getActivityStatusLabel(record.status)} · ${record.teacherName ?? "ไม่ระบุครู"}`}
                                body={record.teacherNotes ?? "ยังไม่มีบันทึกครู"}
                                deleteLabel={`ล้างผลกิจกรรมที่ ${record.activityNumber}`}
                                onDelete={allowMutations && canResetActivity(record) ? () => onStartReset(record) : undefined}
                            >
                                {resetTarget?.id === record.id ? (
                                    <DeleteReasonBox
                                        title={`ล้างผลกิจกรรมที่ ${record.activityNumber}`}
                                        buttonLabel="ล้างผลกิจกรรม"
                                        reasonLabel="เหตุผลการล้างผลกิจกรรม"
                                        reasonPlaceholder="เช่น บันทึกกิจกรรมผิดรายการ ต้องถอยกลับให้ครูแก้ไข"
                                        value={resetReason}
                                        isPending={isPending}
                                        onChange={onReasonChange}
                                        onCancel={onCancelReset}
                                        onDelete={onReset}
                                    />
                                ) : null}
                            </RecordRow>
                        ))}
                    </div>
                </div>
            ))}
            {legacyRecords.length > 0 ? (
                <LegacyActivityNotice count={legacyRecords.length} />
            ) : null}
        </div>
    );
}

function canResetActivity(record: SystemActivityRecord): boolean {
    return (
        record.status === "completed" &&
        canGenerateActivitiesForAssessmentRound(record.assessmentRound)
    );
}

function TerminalActivityNotice({ legacyCount }: { legacyCount: number }) {
    return (
        <div
            className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-sm text-sky-800"
            role="status"
        >
            <p className="font-semibold">
                ผลคัดกรองครั้งที่ 2 เป็นการประเมินปลายเทอม
                ไม่มีชุดกิจกรรมต่อจากผลคัดกรองนี้
            </p>
            {legacyCount > 0 ? (
                <p className="mt-1 text-xs leading-5 text-sky-700">
                    พบข้อมูลกิจกรรมเดิม {legacyCount} รายการ
                    จึงไม่แสดงเป็น workflow กิจกรรมปัจจุบัน
                </p>
            ) : null}
        </div>
    );
}

function LegacyActivityNotice({ count }: { count: number }) {
    return (
        <p
            className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-sm text-sky-800"
            role="status"
        >
            พบข้อมูลกิจกรรมเดิม {count} รายการจากผลคัดกรองที่ไม่ใช่ครั้งที่ 1
            จึงไม่แสดงเป็น workflow กิจกรรมปัจจุบัน
        </p>
    );
}

function groupActivities(records: SystemActivityRecord[]) {
    const groups = new Map<string, SystemActivityRecord[]>();
    for (const record of records) {
        const key = `${record.academicYearLabel}:${record.assessmentRound}`;
        groups.set(key, [...(groups.get(key) ?? []), record]);
    }
    return Array.from(groups, ([key, items]) => ({
        key,
        label: `ผลคัดกรองครั้งที่ ${items[0]?.assessmentRound ?? "-"} · ${items[0]?.academicYearLabel ?? "-"}`,
        records: items,
    }));
}
