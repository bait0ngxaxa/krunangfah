"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle, FileText, Plus } from "lucide-react";
import type { CounselingSession } from "@/lib/actions/counseling.actions";
import type { OffsetPagination } from "@/types/pagination.types";
import { AddCounselingModal } from "./AddCounselingModal";
import { Button } from "@/components/ui/Button";
import { QueryPagination } from "@/components/ui/QueryPagination";
import { useStudentStatusLock } from "@/components/student/profile/StudentStatusContext";

interface CounselingLogTableProps {
    sessions: CounselingSession[];
    pagination: OffsetPagination;
    studentId: string;
    academicYearId?: string;
    readOnly?: boolean;
    isFilteredByAcademicYear?: boolean;
}

export function CounselingLogTable({
    sessions,
    pagination,
    studentId,
    academicYearId,
    readOnly = false,
    isFilteredByAcademicYear = false,
}: CounselingLogTableProps) {
    const router = useRouter();
    const [showAddModal, setShowAddModal] = useState(false);
    const { isLockedByStatus } = useStudentStatusLock();
    const effectiveReadOnly = readOnly || isLockedByStatus;

    const formatDate = (date: Date) => {
        return new Date(date).toLocaleDateString("th-TH", {
            year: "numeric",
            month: "long",
            day: "numeric",
        });
    };

    const refreshCounseling = (): void => {
        router.refresh();
    };

    return (
        <div className="relative overflow-hidden rounded-3xl border border-subtle bg-surface/95 p-6 shadow-sm transition-base duration-300 hover:shadow-md md:p-8">
            {/* Corner decoration */}
            <div className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full bg-emerald-100/45 glow-blob-k125" />

            <h2 className="relative text-2xl font-bold mb-6 flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-200 bg-surface text-emerald-600 shadow-sm">
                    <MessageCircle className="w-5 h-5" aria-hidden="true" />
                </span>
                <span className="text-heading">
                    บันทึกการให้คำปรึกษารายบุคคล
                </span>
            </h2>

            {/* Table */}
            <div className="overflow-x-auto rounded-2xl border border-subtle bg-surface">
                {sessions.length === 0 ? (
                    <div className="p-6 sm:p-12 text-center bg-surface/50">
                        <div className="mx-auto mb-4 inline-flex h-20 w-20 items-center justify-center rounded-2xl border border-subtle bg-surface shadow-sm">
                            <FileText className="w-10 h-10 text-muted-on-tint" aria-hidden="true" />
                        </div>
                        <h3 className="text-lg font-bold text-heading mb-2">
                            {isFilteredByAcademicYear
                                ? "ยังไม่มีบันทึกการให้คำปรึกษาในปี/เทอมที่เลือก"
                                : "ยังไม่มีบันทึกการให้คำปรึกษา"}
                        </h3>
                        <p className="text-muted-on-tint mb-6 font-medium">
                            {isFilteredByAcademicYear
                                ? "ลองเลือกปีการศึกษาอื่น หรือเริ่มต้นบันทึกการให้คำปรึกษาในช่วงนี้"
                                : "เริ่มต้นบันทึกการให้คำปรึกษาเพื่อติดตามความคืบหน้า"}
                        </p>
                    </div>
                ) : (
                    <table
                        className="min-w-full divide-y divide-subtle"
                        aria-label="บันทึกการให้คำปรึกษารายบุคคล"
                    >
                        <thead className="bg-canvas/90">
                            <tr>
                                <th className="px-6 py-4 text-left text-sm font-bold text-body">
                                    ครั้งที่
                                </th>
                                <th className="px-6 py-4 text-left text-sm font-bold text-body">
                                    วันที่
                                </th>
                                <th className="px-6 py-4 text-left text-sm font-bold text-body">
                                    ชื่อ-นามสกุล
                                </th>
                                <th className="px-6 py-4 text-left text-sm font-bold text-body">
                                    สรุปประเด็นที่พูดคุย
                                </th>
                            </tr>
                        </thead>
                        <tbody className="bg-surface/50 divide-y divide-subtle">
                            {sessions.map((session) => (
                                <tr
                                    key={session.id}
                                    className="transition-colors hover:bg-selection/80"
                                >
                                    <td className="px-6 py-4 text-sm font-medium text-heading">
                                        {session.sessionNumber}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-body">
                                        {formatDate(session.sessionDate)}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-heading font-medium">
                                        {session.counselorName}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-body">
                                        <div className="max-w-2xl">
                                            {session.summary}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            <QueryPagination
                page={pagination.page}
                totalPages={pagination.totalPages}
                pageParam="counselingPage"
            />

            {/* Add Button — ซ่อนเมื่อ readOnly */}
            {!effectiveReadOnly && (
                <div className="mt-6 flex justify-end">
                    <Button
                        onClick={(event) => {
                            event.currentTarget.focus();
                            setShowAddModal(true);
                        }}
                        variant="primary"
                        size="lg"
                    >
                        <Plus className="w-5 h-5" aria-hidden="true" />
                        เพิ่มบันทึกการให้คำปรึกษา
                    </Button>
                </div>
            )}

            {/* Add Modal */}
            {!effectiveReadOnly && showAddModal && (
                <AddCounselingModal
                    studentId={studentId}
                    academicYearId={academicYearId}
                    onClose={() => setShowAddModal(false)}
                    onSuccess={refreshCounseling}
                    onAbandon={refreshCounseling}
                />
            )}
        </div>
    );
}
