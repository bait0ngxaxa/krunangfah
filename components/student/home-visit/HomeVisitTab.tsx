"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Home, Plus, MapPin } from "lucide-react";
import { getHomeVisits, type HomeVisitData, type HomeVisitListResponse } from "@/lib/actions/home-visit.actions";
import type { OffsetPagination } from "@/types/pagination.types";
import type { AcademicYearDateRange } from "@/lib/utils/student-detail-filters";
import { HomeVisitCard } from "./HomeVisitCard";
import { AddHomeVisitModal } from "./AddHomeVisitModal";
import { Button } from "@/components/ui/Button";
import { QueryPagination } from "@/components/ui/QueryPagination";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useStudentStatusLock } from "@/components/student/profile/StudentStatusContext";

interface HomeVisitTabProps {
    visits: HomeVisitData[];
    pagination: OffsetPagination;
    studentId: string;
    academicYearId?: string;
    dateRange?: AcademicYearDateRange;
    readOnly?: boolean;
    isFilteredByAcademicYear?: boolean;
}

type Recovery =
    | { status: "idle" | "pending" }
    | { status: "failed"; requestId?: string }
    | { status: "review"; history: HomeVisitListResponse; previousVisits: HomeVisitData[] };

const PAGE_PARAM = "homeVisitPage";

export function HomeVisitTab({
    visits,
    pagination,
    studentId,
    academicYearId,
    dateRange,
    readOnly = false,
    isFilteredByAcademicYear = false,
}: HomeVisitTabProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [showAddModal, setShowAddModal] = useState(false);
    const [recovery, setRecovery] = useState<Recovery>({ status: "idle" });
    const recovering = useRef(false);
    const section = useRef<HTMLDivElement>(null);
    const status = useRef<HTMLDivElement>(null);
    const recoveryError = useRef<HTMLDivElement>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const latestServerVisits = useRef(visits);
    const { isLockedByStatus } = useStudentStatusLock();
    const effectiveReadOnly = readOnly || isLockedByStatus;

    useLayoutEffect(() => {
        latestServerVisits.current = visits;
    }, [visits]);

    useLayoutEffect(() => {
        if (recovery.status === "pending") status.current?.focus();
        if (recovery.status === "failed") recoveryError.current?.focus();
        if (recovery.status === "review" && document.activeElement === status.current) {
            heading.current?.focus();
        }
    }, [recovery.status]);

    const handleSuccess = () => {
        router.refresh();
    };

    const recoverLatestHistory = async (): Promise<void> => {
        if (recovering.current) return;
        recovering.current = true;
        setShowAddModal(false);
        setRecovery({ status: "pending" });
        const origin = new URL(window.location.href);
        const currentLocation = (): URL | null => {
            if (!section.current?.isConnected) return null;
            const url = new URL(window.location.href);
            return url.pathname === origin.pathname &&
                url.searchParams.get("year") === origin.searchParams.get("year") &&
                url.searchParams.get("tab") === origin.searchParams.get("tab") ? url : null;
        };

        try {
            const result = await getHomeVisits(studentId, {
                page: 1, pageSize: pagination.pageSize, academicYearId, dateRange,
            });
            const url = currentLocation();
            if (!url) return;
            if (result.status === "success" || result.status === "empty") {
                url.searchParams.delete(PAGE_PARAM);
                // The server read already supplied this page. Keep the current tab
                // mounted and update only the pagination parameter in browser history.
                window.history.replaceState(null, "", url);
                setRecovery({
                    status: "review", history: result.data, previousVisits: latestServerVisits.current,
                });
            } else {
                setRecovery({
                    status: "failed",
                    requestId: result.status === "transient_error" ? result.requestId : undefined,
                });
            }
        } catch {
            if (currentLocation()) setRecovery({ status: "failed" });
        } finally {
            recovering.current = false;
        }
    };

    const recoveredHistory = recovery.status === "review" &&
        recovery.previousVisits === visits && !searchParams.has(PAGE_PARAM)
        ? recovery.history
        : null;
    const visibleVisits = recoveredHistory?.visits ?? visits;
    const visiblePagination = recoveredHistory?.pagination ?? pagination;
    const recoveryBlocked = recovery.status === "pending" || recovery.status === "failed";

    return (
        <div ref={section} className="relative overflow-hidden rounded-3xl border border-subtle bg-surface/95 p-6 shadow-sm transition-base duration-300 hover:shadow-md md:p-8">
            {/* Corner decoration */}
            <div className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full bg-emerald-100/45 glow-blob-k125" />

            <h2 ref={heading} tabIndex={-1} className="relative mb-6 flex scroll-mt-24 items-center gap-2 text-2xl font-bold">
                <Home className="w-6 h-6 text-emerald-500" aria-hidden="true" />
                <span className="text-heading">
                    บันทึกการเยี่ยมบ้าน
                </span>
                {visibleVisits.length > 0 && (
                    <span className="ml-2 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-sm font-bold text-emerald-700">
                        ทั้งหมด {visiblePagination.total} ครั้ง
                    </span>
                )}
            </h2>

            <div ref={status} tabIndex={-1} className="scroll-mt-24" role="status" aria-label="การตรวจสอบรายการเยี่ยมบ้าน">
                {recovery.status === "pending" && (
                    <p className="mb-4 text-sm font-medium text-slate-700">
                        กำลังตรวจสอบรายการเยี่ยมบ้านล่าสุด…
                    </p>
                )}
            </div>
            {recovery.status === "failed" && (
                <div ref={recoveryError} tabIndex={-1} className="mb-4 scroll-mt-24">
                    <QueryErrorState
                        requestId={recovery.requestId}
                        title="ยังตรวจสอบรายการเยี่ยมบ้านไม่ได้"
                        message="รายการอาจถูกบันทึกแล้ว กรุณาลองโหลดข้อมูลอีกครั้งก่อนสร้างรายการใหม่"
                        onRetry={recoverLatestHistory}
                    />
                </div>
            )}

            {/* Visit list */}
            {visibleVisits.length === 0 ? (
                <div className="p-6 sm:p-12 text-center bg-surface/50 rounded-xl border border-subtle">
                    <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-gray-100 flex items-center justify-center">
                        <MapPin className="w-10 h-10 text-gray-400" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg font-bold text-heading mb-2">
                        {isFilteredByAcademicYear
                            ? "ยังไม่มีบันทึกการเยี่ยมบ้านในปี/เทอมที่เลือก"
                            : "ยังไม่มีบันทึกการเยี่ยมบ้าน"}
                    </h3>
                    <p className="text-muted-on-tint mb-6 font-medium">
                        {isFilteredByAcademicYear
                            ? "ลองเลือกปีการศึกษาอื่น หรือเริ่มต้นบันทึกการเยี่ยมบ้านในช่วงนี้"
                            : "เริ่มต้นบันทึกการเยี่ยมบ้านเพื่อติดตามสภาพความเป็นอยู่ของนักเรียน"}
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    {visibleVisits.map((visit) => (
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
                page={visiblePagination.page}
                totalPages={visiblePagination.totalPages}
                pageParam={PAGE_PARAM}
                disabled={recoveryBlocked}
            />

            {/* Add Button */}
            {!effectiveReadOnly && (
                <div className="mt-6 flex justify-end">
                    <Button
                        onClick={(event) => {
                            event.currentTarget.focus();
                            setShowAddModal(true);
                        }}
                        disabled={recoveryBlocked}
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
                    onRecover={recoverLatestHistory}
                />
            )}
        </div>
    );
}
