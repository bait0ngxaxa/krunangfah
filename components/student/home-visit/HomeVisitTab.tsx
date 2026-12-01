"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Home, Plus, MapPin } from "lucide-react";
import type { HomeVisitData } from "@/lib/actions/home-visit.actions";
import type { OffsetPagination } from "@/types/pagination.types";
import { HomeVisitCard } from "./HomeVisitCard";
import { AddHomeVisitModal } from "./AddHomeVisitModal";
import { Button } from "@/components/ui/Button";
import { QueryPagination } from "@/components/ui/QueryPagination";
import { useStudentStatusLock } from "@/components/student/profile/StudentStatusContext";

interface HomeVisitTabProps {
    visits: HomeVisitData[];
    pagination: OffsetPagination;
    studentId: string;
    academicYearId?: string;
    readOnly?: boolean;
    isFilteredByAcademicYear?: boolean;
}

export function HomeVisitTab({
    visits,
    pagination,
    studentId,
    academicYearId,
    readOnly = false,
    isFilteredByAcademicYear = false,
}: HomeVisitTabProps) {
    const router = useRouter();
    const [showAddModal, setShowAddModal] = useState(false);
    const { isLockedByStatus } = useStudentStatusLock();
    const effectiveReadOnly = readOnly || isLockedByStatus;

    const handleSuccess = () => {
        router.refresh();
    };

    return (
        <div className="relative overflow-hidden rounded-3xl border border-gray-200 bg-white/95 p-6 shadow-sm transition-base duration-300 hover:shadow-md md:p-8">
            {/* Corner decoration */}
            <div className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full bg-emerald-100/45 glow-blob-k125" />

            <h2 className="relative text-2xl font-bold mb-6 flex items-center gap-2">
                <Home className="w-6 h-6 text-emerald-500" aria-hidden="true" />
                <span className="text-gray-800">
                    บันทึกการเยี่ยมบ้าน
                </span>
                {visits.length > 0 && (
                    <span className="ml-2 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-sm font-bold text-emerald-700">
                        ทั้งหมด {pagination.total} ครั้ง
                    </span>
                )}
            </h2>

            {/* Visit list */}
            {visits.length === 0 ? (
                <div className="p-6 sm:p-12 text-center bg-white/50 rounded-xl border border-gray-100">
                    <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-gray-100 flex items-center justify-center">
                        <MapPin className="w-10 h-10 text-gray-400" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg font-bold text-gray-800 mb-2">
                        {isFilteredByAcademicYear
                            ? "ยังไม่มีบันทึกการเยี่ยมบ้านในปี/เทอมที่เลือก"
                            : "ยังไม่มีบันทึกการเยี่ยมบ้าน"}
                    </h3>
                    <p className="text-gray-500 mb-6 font-medium">
                        {isFilteredByAcademicYear
                            ? "ลองเลือกปีการศึกษาอื่น หรือเริ่มต้นบันทึกการเยี่ยมบ้านในช่วงนี้"
                            : "เริ่มต้นบันทึกการเยี่ยมบ้านเพื่อติดตามสภาพความเป็นอยู่ของนักเรียน"}
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    {visits.map((visit) => (
                        <HomeVisitCard
                            key={visit.id}
                            visit={visit}
                            readOnly={effectiveReadOnly}
                            onDeleted={handleSuccess}
                        />
                    ))}
                </div>
            )}

            <QueryPagination
                page={pagination.page}
                totalPages={pagination.totalPages}
                pageParam="homeVisitPage"
            />

            {/* Add Button */}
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
                        เพิ่มบันทึกการเยี่ยมบ้าน
                    </Button>
                </div>
            )}

            {/* Add Modal */}
            {!effectiveReadOnly && showAddModal && (
                <AddHomeVisitModal
                    studentId={studentId}
                    academicYearId={academicYearId}
                    onClose={() => setShowAddModal(false)}
                    onRefresh={handleSuccess}
                />
            )}
        </div>
    );
}
