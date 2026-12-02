import { StudentDashboardSkeleton } from "@/components/student/dashboard/StudentDashboardSkeleton";
import { Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
    return (
        <div
            className="relative min-h-screen overflow-hidden bg-slate-50 px-4 py-4 lg:py-8"
            role="status"
            aria-label="กำลังโหลดหน้านักเรียน"
        >
            <div className="max-w-4xl mx-auto relative z-10">
                {/* Header Skeleton */}
                <div className="mb-4 lg:mb-6">
                    <Skeleton className="h-10 w-48 rounded-full" />
                </div>

                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 bg-surface lg:mb-8 lg:flex-nowrap lg:gap-0 p-4 rounded-2xl shadow-sm border-2 border-subtle">
                    <div>
                        <Skeleton className="mb-2 h-8 w-48 rounded" />
                        <Skeleton className="h-4 w-64 max-w-full rounded" />
                    </div>
                    <Skeleton className="h-10 w-32 rounded-full" />
                </div>

                {/* Dashboard Skeleton */}
                <StudentDashboardSkeleton />
            </div>
        </div>
    );
}
