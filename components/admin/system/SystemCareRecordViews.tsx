import type { ReactNode } from "react";
import { ClipboardList, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { canGenerateActivitiesForAssessmentRound } from "@/lib/actions/activity/constants";
import type { SystemCareRecordResponse } from "@/lib/actions/system-admin/types";
import { getActivityStatusLabel, getPhqRiskLevelLabel } from "./labels";

export function SummaryGrid({ data }: { data: SystemCareRecordResponse }) {
    const latestPhq = data.phqResults[0];
    const activeActivityProgress = data.activityProgress.filter((record) =>
        canGenerateActivitiesForAssessmentRound(record.assessmentRound),
    );
    const latestActivity = activeActivityProgress.at(-1);
    const isTerminalAssessment =
        latestPhq !== undefined &&
        !canGenerateActivitiesForAssessmentRound(latestPhq.assessmentRound);
    return (
        <div className="grid gap-3 sm:grid-cols-3">
            <SummaryCard
                label="PHQ ล่าสุด"
                value={latestPhq ? `${latestPhq.totalScore} คะแนน` : "-"}
                detail={latestPhq ? `${getPhqRiskLevelLabel(latestPhq.riskLevel)} · รอบ ${latestPhq.assessmentRound}` : "ไม่มีข้อมูล"}
            />
            <SummaryCard
                label="กิจกรรม"
                value={`${activeActivityProgress.length} รายการ`}
                detail={
                    isTerminalAssessment
                        ? `ผลคัดกรองครั้งที่ ${latestPhq.assessmentRound} ไม่มีชุดกิจกรรม`
                        : latestActivity
                          ? `ล่าสุด: ${getActivityStatusLabel(latestActivity.status)}`
                          : "ไม่มีข้อมูล"
                }
            />
            <SummaryCard
                label="ส่งต่อ"
                value={data.referral ? "มีรายการส่งต่อ" : "-"}
                detail={data.referral?.toTeacherName ?? "ไม่มีข้อมูล"}
            />
        </div>
    );
}

export function RecordSection({
    title,
    icon,
    children,
}: {
    title: string;
    icon: ReactNode;
    children: ReactNode;
}) {
    return (
        <div className="rounded-2xl border border-subtle bg-surface p-4">
            <div className="flex items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-950">
                    {icon}
                    {title}
                </h3>
            </div>
            <div className="mt-3 space-y-2">{children}</div>
        </div>
    );
}

export function RecordRow({
    title,
    subtitle,
    body,
    meta,
    children,
    actions,
    onDelete,
    deleteLabel = "ลบรายการ",
}: {
    title: string;
    subtitle: string;
    body: string;
    meta?: string;
    children?: ReactNode;
    actions?: ReactNode;
    onDelete?: () => void;
    deleteLabel?: string;
}) {
    return (
        <article className="rounded-xl border border-subtle bg-gray-50 p-3">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-950">{title}</p>
                    <p className="mt-1 text-xs font-medium text-body">{subtitle}</p>
                </div>
                {actions || onDelete ? (
                    <div className="flex shrink-0 gap-1">
                        {actions}
                        {onDelete ? (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={deleteLabel}
                                onClick={onDelete}
                            >
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        ) : null}
                    </div>
                ) : null}
            </div>
            <p className="mt-2 line-clamp-3 text-sm leading-6 text-body">{body}</p>
            {meta ? <p className="mt-2 text-xs font-medium text-muted-on-tint">{meta}</p> : null}
            {children}
        </article>
    );
}

export function EmptyState() {
    return (
        <p className="rounded-xl border border-dashed border-subtle bg-gray-50 p-3 text-sm font-medium text-muted-on-tint">
            ยังไม่มีข้อมูล
        </p>
    );
}

export function DeleteReasonBox({
    title,
    buttonLabel,
    reasonLabel = "เหตุผลการลบ",
    reasonPlaceholder = "ระบุเหตุผลการลบ เช่น ข้อมูลผิดหรือบันทึกซ้ำ",
    value,
    isPending,
    onChange,
    onCancel,
    onDelete,
}: {
    title: string;
    buttonLabel: string;
    reasonLabel?: string;
    reasonPlaceholder?: string;
    value: string;
    isPending: boolean;
    onChange: (value: string) => void;
    onCancel: () => void;
    onDelete: () => void;
}) {
    return (
        <div className="rounded-2xl border border-red-100 bg-red-50 p-4">
            <p className="text-sm font-semibold text-red-900">{title}</p>
            <label className="mt-3 block">
                <span className="text-sm font-semibold text-red-900">
                    {reasonLabel}
                </span>
                <textarea
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    rows={3}
                    placeholder={reasonPlaceholder}
                    className="mt-2 w-full resize-none rounded-xl border border-red-100 bg-surface px-3 py-2.5 text-sm font-medium text-heading outline-none placeholder:text-muted-on-tint focus:border-red-300 focus:ring-2 focus:ring-red-100"
                />
            </label>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="ghost" disabled={isPending} onClick={onCancel}>
                    ยกเลิก
                </Button>
                <Button type="button" variant="danger" disabled={isPending} onClick={onDelete} aria-busy={isPending}>
                    <Trash2 className="h-4 w-4" />
                    {buttonLabel}
                </Button>
            </div>
        </div>
    );
}

function SummaryCard({
    label,
    value,
    detail,
}: {
    label: string;
    value: string;
    detail: string;
}) {
    return (
        <div className="rounded-xl border border-subtle bg-gray-50 p-3">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-on-tint">
                <ClipboardList className="h-4 w-4" />
                {label}
            </div>
            <p className="mt-2 text-lg font-semibold leading-6 text-gray-950">{value}</p>
            <p className="mt-1 truncate text-xs font-medium text-body">{detail}</p>
        </div>
    );
}
