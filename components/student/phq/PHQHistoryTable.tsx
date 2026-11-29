"use client";

import type { OffsetPagination } from "@/types/pagination.types";
import {
    getRiskLevelConfig,
    type RiskLevel,
} from "@/lib/constants/risk-levels";
import { formatAcademicYear } from "@/lib/utils/academic-year";
import { AlertTriangle, ClipboardList } from "lucide-react";
import { QueryPagination } from "@/components/ui/QueryPagination";

interface PHQResult {
    id: string;
    totalScore: number;
    riskLevel: string;
    createdAt: Date;
    assessmentRound: number;
    q9a: boolean;
    q9b: boolean;
    academicYear: {
        year: number;
        semester: number;
    };
}

interface PHQHistoryTableProps {
    results: PHQResult[];
    pagination: OffsetPagination;
}

export function PHQHistoryTable({ results, pagination }: PHQHistoryTableProps) {
    if (pagination.total === 0) {
        return (
            <div className="relative overflow-hidden rounded-3xl border border-gray-200 bg-white p-5 md:p-8 text-center shadow-sm">
                <p className="relative text-gray-500">
                    ยังไม่มีประวัติการคัดกรอง
                </p>
            </div>
        );
    }

    return (
        <div className="relative overflow-hidden rounded-3xl border border-gray-200 bg-white/95 p-4 shadow-sm transition-base duration-300 md:p-8">
            <div className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full bg-emerald-100/45 glow-blob-k125" />
            <h2 className="relative text-2xl font-bold mb-4 flex items-center gap-3 md:mb-6">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-200 bg-white text-[var(--brand-primary)] shadow-sm">
                    <ClipboardList className="w-5 h-5" aria-hidden="true" />
                </span>
                <span className="wrap-break-word text-gray-800">
                    ประวัติการคัดกรองสุขภาพจิต
                </span>
            </h2>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto rounded-2xl border border-gray-200 md:block">
                <table
                    className="w-full"
                    aria-label="ประวัติการคัดกรองสุขภาพจิต"
                >
                    <thead>
                        <tr className="border-b border-gray-200 bg-slate-50/90">
                            <th className="text-left py-4 px-6 font-bold text-gray-700">
                                ปีการศึกษา/เทอม/ครั้งที่
                            </th>
                            <th className="text-center py-4 px-6 font-bold text-gray-700">
                                คะแนนรวม
                            </th>
                            <th className="text-left py-4 px-6 font-bold text-gray-700">
                                ระดับความเสี่ยง
                            </th>
                            <th className="text-center py-4 px-6 font-bold text-gray-700">
                                หมายเหตุ
                            </th>
                            <th className="text-left py-4 px-6 font-bold text-gray-700">
                                วันที่
                            </th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {results.map((result) => {
                            const risk = getRiskLevelConfig(
                                result.riskLevel as RiskLevel,
                            );
                            const hasWarning = result.q9a || result.q9b;

                            return (
                                <tr
                                    key={result.id}
                                    className="transition-colors hover:bg-slate-50/80"
                                >
                                    <td className="py-4 px-6 font-semibold text-gray-700">
                                        {formatAcademicYear(
                                            result.academicYear.year,
                                            result.academicYear.semester,
                                        )}{" "}
                                        ครั้งที่ {result.assessmentRound}
                                    </td>
                                    <td className="py-4 px-6 text-center font-bold text-gray-800 tabular-nums">
                                        {result.totalScore}
                                    </td>
                                    <td className="py-4 px-6">
                                        <span
                                            className={`inline-block px-3 py-1 rounded-full text-sm font-bold shadow-sm ${risk.bgMedium} ${risk.textColorDark}`}
                                        >
                                            {risk.label}
                                        </span>
                                    </td>
                                    <td className="py-4 px-6">
                                        {hasWarning && (
                                            <div className="space-y-1">
                                                {result.q9a && (
                                                    <div className="flex items-center gap-1.5 text-orange-600 text-sm font-medium">
                                                        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                                                        <span>
                                                            มีความคิดฆ่าตัวตาย
                                                        </span>
                                                    </div>
                                                )}
                                                {result.q9b && (
                                                    <div className="flex items-center gap-1.5 text-red-700 text-sm font-medium">
                                                        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                                                        <span>
                                                            เคยลงมือฆ่าตัวตาย
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </td>
                                    <td className="py-4 px-6 text-gray-600">
                                        {new Date(
                                            result.createdAt,
                                        ).toLocaleDateString("th-TH", {
                                            year: "numeric",
                                            month: "short",
                                            day: "numeric",
                                        })}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            {/* Mobile Cards */}
            <div className="space-y-3 md:hidden">
                {results.map((result) => {
                    const risk = getRiskLevelConfig(
                        result.riskLevel as RiskLevel,
                    );
                    const hasWarning = result.q9a || result.q9b;

                    return (
                        <div
                            key={result.id}
                            className="rounded-2xl border border-gray-200 bg-white p-3 shadow-sm transition-base hover:shadow-md"
                        >
                            <div className="mb-3 wrap-anywhere">
                                <div>
                                    <div className="mb-1 text-sm font-medium text-slate-500">
                                        {formatAcademicYear(
                                            result.academicYear.year,
                                            result.academicYear.semester,
                                            "long",
                                        )}{" "}
                                        ครั้งที่ {result.assessmentRound}
                                    </div>
                                    <div className="font-bold text-gray-800">
                                        {new Date(
                                            result.createdAt,
                                        ).toLocaleDateString("th-TH", {
                                            year: "numeric",
                                            month: "long",
                                            day: "numeric",
                                        })}
                                    </div>
                                </div>
                            </div>
                            {hasWarning && (
                                <div className="mb-3 space-y-1 rounded-xl border border-orange-200 bg-orange-50 p-3 wrap-anywhere">
                                    {result.q9a && (
                                        <div className="flex items-center gap-1.5 text-orange-600 text-sm font-medium">
                                            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                                            <span>มีความคิดฆ่าตัวตาย</span>
                                        </div>
                                    )}
                                    {result.q9b && (
                                        <div className="flex items-center gap-1.5 text-red-700 text-sm font-medium">
                                            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                                            <span>เคยลงมือฆ่าตัวตาย</span>
                                        </div>
                                    )}
                                </div>
                            )}
                            <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-xl bg-gray-50 px-3 py-2">
                                    <span className="text-sm text-gray-600 font-medium">
                                        คะแนนรวม
                                    </span>
                                    <span className="font-bold text-gray-900 text-lg tabular-nums">
                                        {result.totalScore}
                                    </span>
                                </div>
                                <div>
                                    <span
                                        className={`inline-block px-4 py-2 rounded-xl text-sm font-bold w-full text-center ${risk.bgMedium} ${risk.textColorDark}`}
                                    >
                                        {risk.label}
                                    </span>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            <QueryPagination
                page={pagination.page}
                totalPages={pagination.totalPages}
                pageParam="phqPage"
                compactOnMobile
            />
        </div>
    );
}
