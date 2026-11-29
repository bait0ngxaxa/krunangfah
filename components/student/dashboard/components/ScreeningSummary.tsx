import Link from "next/link";
import { buildStudentDetailListQuery, buildStudentListHref } from "@/lib/utils/student-list-return";
import { ClipboardCheck } from "lucide-react";
import { UNSCREENED_THIS_YEAR_HINT } from "@/lib/constants/student-filters";
import { RiskGroupSection } from "../../phq/RiskGroupSection";
import type {
    Student,
    GroupedStudents,
    RiskLevel,
    StudentGroupCounts,
    StudentDashboardFilters,
} from "../types";

function getStudentsByLevel(
    groupedStudents: GroupedStudents,
    level: RiskLevel,
): Student[] {
    switch (level) {
        case "red":
            return groupedStudents.red;
        case "orange":
            return groupedStudents.orange;
        case "yellow":
            return groupedStudents.yellow;
        case "green":
            return groupedStudents.green;
        case "blue":
            return groupedStudents.blue;
    }
}

function getRiskCount(riskCounts: StudentGroupCounts, level: RiskLevel): number {
    switch (level) {
        case "red":
            return riskCounts.red;
        case "orange":
            return riskCounts.orange;
        case "yellow":
            return riskCounts.yellow;
        case "green":
            return riskCounts.green;
        case "blue":
            return riskCounts.blue;
    }
}

interface ScreeningSummaryProps {
    displayedStudentCount: number;
    filteredStudentCount: number;
    groupedStudents: GroupedStudents;
    selectedClass: string;
    classes: string[];
    riskLevels: readonly RiskLevel[];
    riskCounts: StudentGroupCounts;
    filters?: StudentDashboardFilters;
    pagination: {
        page: number;
        totalPages: number;
        hasNextPage: boolean;
        hasPreviousPage: boolean;
    };
    readOnly?: boolean;
    currentAcademicYearId?: string | null;
    /** Same phrase as the pie chart title, e.g. "ผลคัดกรองล่าสุดของนักเรียนแต่ละคน". */
    scopeLabel?: string;
    /** While the unscreened filter is on, explain what the group may mean. */
    showUnscreenedHint?: boolean;
}

function formatCount(count: number): string {
    if (!Number.isFinite(count) || count < 0) {
        return "0";
    }

    return count.toLocaleString("th-TH");
}

export function ScreeningSummary({
    displayedStudentCount,
    filteredStudentCount,
    groupedStudents,
    selectedClass,
    classes,
    riskLevels,
    riskCounts,
    filters,
    pagination,
    readOnly = false,
    currentAcademicYearId = null,
    scopeLabel,
    showUnscreenedHint = false,
}: ScreeningSummaryProps) {
    const studentDetailQuery = buildStudentDetailListQuery(filters, pagination.page);
    // A selected term already scopes every result; only "latest" can be stale.
    const flagNotScreenedThisTerm = !filters?.academicYearId;

    return (
        <div className="space-y-3 lg:space-y-5">
            <div className="relative overflow-hidden rounded-2xl border border-white/80 bg-white/90 shadow-[0_8px_30px_rgb(0,0,0,0.08)] ring-1 ring-slate-900/5">
                <div className="absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-emerald-300/30 to-transparent" />

                <div className="relative z-10 flex flex-col gap-3 px-3 py-3 sm:flex-row lg:px-5 lg:py-4 sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                        <div className="rounded-xl border border-violet-100 bg-linear-to-br from-violet-50 to-fuchsia-50 p-2.5 text-violet-600 shadow-sm">
                            <ClipboardCheck
                                className="h-5 w-5"
                                aria-hidden="true"
                            />
                        </div>
                        <div className="min-w-0">
                            <h3 className="break-words text-[15px] font-extrabold tracking-tight text-slate-800">
                                สรุปผลการคัดกรอง
                            </h3>
                            <p className="mt-0.5 break-words text-xs font-medium text-slate-500">
                                {selectedClass === "all"
                                    ? classes.length === 1
                                        ? `ห้อง ${classes[0]}`
                                        : "ทุกห้องเรียน"
                                    : `ห้อง ${selectedClass}`}
                                {scopeLabel ? ` · ${scopeLabel}` : null}
                            </p>
                            {showUnscreenedHint ? (
                                <p className="mt-1 break-words text-xs font-medium text-amber-700">
                                    {UNSCREENED_THIS_YEAR_HINT}
                                </p>
                            ) : null}
                        </div>
                    </div>
                    <span className="w-fit rounded-full border border-violet-100 bg-violet-50 px-3.5 py-1.5 text-xs font-bold text-violet-700 shadow-sm">
                        {formatCount(displayedStudentCount)} /{" "}
                        {formatCount(filteredStudentCount)} คน
                    </span>
                </div>
            </div>

            {riskLevels.map((level) => (
                <RiskGroupSection
                    key={level}
                    level={level}
                    students={getStudentsByLevel(groupedStudents, level)}
                    totalCount={getRiskCount(riskCounts, level)}
                    viewAllHref={buildStudentListHref({ ...filters, riskLevel: level }, 1)}
                    readOnly={readOnly}
                    studentDetailQuery={studentDetailQuery}
                    currentAcademicYearId={currentAcademicYearId}
                    flagNotScreenedThisTerm={flagNotScreenedThisTerm}
                />
            ))}

            {pagination.totalPages > 1 ? (
                <nav
                    aria-label="การแบ่งหน้ารายชื่อนักเรียน"
                    className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3 shadow-[0_8px_24px_rgba(15,23,42,0.06)] sm:flex-row sm:items-center sm:justify-between lg:gap-3 lg:py-4"
                >
                    <p className="break-words text-sm font-medium text-slate-500">
                        หน้า {formatCount(pagination.page)} จาก{" "}
                        {formatCount(pagination.totalPages)}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 max-sm:grid max-sm:grid-cols-2">
                        {pagination.hasPreviousPage ? (
                            <Link
                                href={buildStudentListHref(filters, pagination.page - 1)}
                                scroll={false}
                                className="inline-flex min-h-11 items-center justify-center rounded-full border text-center wrap-anywhere border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 shadow-sm transition hover:border-slate-300 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
                            >
                                ก่อนหน้า
                            </Link>
                        ) : (
                            <span
                                className="inline-flex min-h-11 items-center justify-center rounded-full border text-center wrap-anywhere border-slate-200 bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-400"
                                aria-disabled="true"
                            >
                                ก่อนหน้า
                            </span>
                        )}

                        {pagination.hasNextPage ? (
                            <Link
                                href={buildStudentListHref(filters, pagination.page + 1)}
                                scroll={false}
                                className="inline-flex min-h-11 items-center justify-center rounded-full border text-center wrap-anywhere border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                            >
                                ถัดไป
                            </Link>
                        ) : (
                            <span
                                className="inline-flex min-h-11 items-center justify-center rounded-full border text-center wrap-anywhere border-slate-200 bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-400"
                                aria-disabled="true"
                            >
                                ถัดไป
                            </span>
                        )}
                    </div>
                </nav>
            ) : null}
        </div>
    );
}
