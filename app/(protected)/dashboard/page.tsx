import { Suspense } from "react";

import { requireAuth } from "@/lib/auth/session";
import { CalendarDays } from "lucide-react";
import { BrandIcon } from "@/components/ui/BrandIcon";
import { getDashboardData } from "@/lib/actions/dashboard.actions";
import { getCurrentAcademicYearRecord } from "@/lib/actions/academic-year.actions";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import {
    USER_ROLE_LABELS,
    PROJECT_ROLE_LABELS_EXT,
} from "@/lib/constants/roles";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { ActionCard } from "@/components/dashboard/cards/ActionCard";
import { DashboardActionList } from "@/components/dashboard/DashboardActionList";
import { DashboardContentSkeleton } from "@/components/dashboard/DashboardContentSkeleton";
import { PageBanner } from "@/components/ui/PageBanner";
import type { StatItem } from "@/components/dashboard/DashboardHeader";

import type { ReactElement } from "react";
import type { Metadata } from "next";
import type { Session } from "next-auth";

export const metadata: Metadata = {
    title: "หน้าหลัก | โครงการครูนางฟ้า",
    description: "หน้าหลักสำหรับครู",
};

function formatCount(value: number | null | undefined): string {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
        return "0";
    }

    return value.toLocaleString("th-TH");
}

function cleanDisplayText(value: string | null | undefined): string {
    const text = value?.trim();
    return text && text.length > 0 ? text : "ไม่ระบุ";
}

type DashboardData = Extract<
    Awaited<ReturnType<typeof getDashboardData>>,
    { status: "success" | "empty" }
>["data"];

function getSchoolCount(dashboardData: DashboardData): number | undefined {
    return "schoolCount" in dashboardData ? dashboardData.schoolCount : undefined;
}

function buildAdminStats(
    studentCount: number,
    schoolCount?: number,
): StatItem[] {
    const stats: StatItem[] = [
        {
            icon: <BrandIcon name="students" variant="compact" size={14} className="text-heading" />,
            label: "นักเรียนคัดกรองทั้งหมด",
            value: formatCount(studentCount),
            unit: "คน",
            color: "pink",
        },
    ];
    if (schoolCount !== undefined) {
        stats.push({
            icon: <BrandIcon name="school" variant="brand" size={18} />,
            label: "โรงเรียน",
            value: formatCount(schoolCount),
            unit: "โรงเรียน",
            color: "purple",
        });
    }
    return stats;
}

function buildTeacherStats(
    studentCount: number,
    advisoryClass: string,
    projectRole: string,
    isClassTeacher: boolean,
): StatItem[] {
    const extMap = new Map(Object.entries(PROJECT_ROLE_LABELS_EXT));
    const roleLabel = extMap.get(projectRole) ?? projectRole;
    const stats: StatItem[] = [
        {
            icon: <BrandIcon name="students" variant="compact" size={14} className="text-heading" />,
            label: "จำนวนนักเรียนคัดกรอง",
            value: formatCount(studentCount),
            unit: "คน",
            color: "pink",
        },
    ];
    if (isClassTeacher) {
        stats.push({
            icon: <BrandIcon name="classroom" variant="brand" size={18} />,
            label: "ห้องที่ดูแล",
            value: cleanDisplayText(advisoryClass),
            color: "blue",
        });
    }
    stats.push({
        icon: <BrandIcon name="role" variant="brand" size={18} />,
        label: "บทบาท",
        value: cleanDisplayText(roleLabel),
        color: "orange",
    });
    return stats;
}

export default async function DashboardPage(): Promise<ReactElement> {
    const session = await requireAuth();

    return (
        <div className="lg:min-h-screen">
            <Suspense fallback={<DashboardContentSkeleton />}>
                <DashboardContent session={session} />
            </Suspense>
        </div>
    );
}

async function DashboardContent({ session }: { session: Session }) {
    const dashboardResult = await getDashboardData();
    if (dashboardResult.status === "transient_error") {
        return (
            <QueryErrorState
                requestId={dashboardResult.requestId}
                message={dashboardResult.message}
            />
        );
    }
    if (
        dashboardResult.status === "forbidden" ||
        dashboardResult.status === "not_found"
    ) {
        return (
            <p role="alert" className="py-10 text-center text-body">
                ไม่มีสิทธิ์เข้าถึงข้อมูลหน้าหลัก
            </p>
        );
    }
    const dashboardData = dashboardResult.data;

    const { teacher, studentCount } = dashboardData;
    const userRole = session.user.role;
    const isSystemAdmin = userRole === "system_admin";
    const schoolCount = getSchoolCount(dashboardData);

    if (isSystemAdmin) {
        return (
            <div className="max-w-4xl mx-auto relative z-10 px-4 sm:px-6 lg:px-8 py-6 space-y-4">
                <DashboardHeader
                    teacherName={cleanDisplayText(
                        session.user.name || "System Admin",
                    )}
                    schoolName="ผู้ดูแลระบบ (ทุกโรงเรียน)"
                    subtitle="ผู้ดูแลระบบ"
                    variant="system_admin"
                    stats={buildAdminStats(studentCount, schoolCount)}
                />
                <DashboardActionList
                    userRole={userRole}
                    studentCount={studentCount}
                    isPrimary={session.user.isPrimary}
                />
            </div>
        );
    }

    if (!teacher) {
        return (
            <div className="max-w-4xl mx-auto relative z-10 px-4 sm:px-6 lg:px-8 py-6">
                <div className="text-center py-8">
                    <BrandIcon name="role" variant="brand" size={40} className="mx-auto mb-5" />
                    <h1 className="text-2xl sm:text-3xl font-bold text-heading mb-3">
                        ยินดีต้อนรับสู่โครงการครูนางฟ้า
                    </h1>
                    <p className="text-base text-muted-on-tint mb-8">
                        กรุณากรอกข้อมูลครูเพื่อเริ่มใช้งานระบบ
                    </p>
                    <ActionCard
                        title="เพิ่มข้อมูลครู"
                        description="กรอกข้อมูลส่วนตัวและบทบาทในโครงการ"
                        buttonText="กรอกข้อมูลครู"
                        href="/teacher-profile"
                        variant="primary"
                    />
                </div>
            </div>
        );
    }

    const isClassTeacher = userRole === "class_teacher";
    const currentAcademicYearResult = await getCurrentAcademicYearRecord();
    if (currentAcademicYearResult.status === "transient_error") {
        return (
            <QueryErrorState
                requestId={currentAcademicYearResult.requestId}
                message={currentAcademicYearResult.message}
            />
        );
    }
    if (
        currentAcademicYearResult.status === "forbidden" ||
        currentAcademicYearResult.status === "not_found"
    ) {
        return (
            <p role="alert" className="py-10 text-center text-body">
                ไม่มีสิทธิ์เข้าถึงข้อมูลปีการศึกษา
            </p>
        );
    }
    const currentAcademicYear = currentAcademicYearResult.data;
    const teacherName = cleanDisplayText(
        `${teacher.firstName ?? ""} ${teacher.lastName ?? ""}`,
    );
    const schoolName = cleanDisplayText(teacher.user?.school?.name);
    const academicYearText = currentAcademicYear
        ? `${currentAcademicYear.year} เทอม ${currentAcademicYear.semester}`
        : "ไม่ระบุ";

    return (
        <>
            <PageBanner
                title="ระบบดูแลช่วยเหลือนักเรียน"
                subtitle={
                    <>
                        เพื่อการดูแลสุขภาพจิตนักเรียน
                        <br />
                        Angel Teacher Creative Assets
                    </>
                }
                imageSrc="/image/dashboard/main.webp"
                imageAlt="หน้าหลักระบบดูแลช่วยเหลือนักเรียน"
                compactMobile
                imageDimensions={{ width: 1920, height: 1080 }}
                imageSizes="(min-width: 1024px) 680px, (min-width: 640px) 288px, 208px"
                imageContainerClassName="relative z-10 mx-auto flex w-52 max-w-full items-end pointer-events-none sm:w-72 lg:absolute lg:bottom-0 lg:left-1/2 lg:w-[680px] lg:-translate-x-1/2"
                showBackButton={false}
                actionNode={
                    <div className="inline-flex min-w-0 items-center gap-2 rounded-full border border-control bg-jade px-4 py-2 text-sm font-bold text-on-brand shadow-md">
                        <CalendarDays className="h-5 w-5 shrink-0" />
                        <span className="min-w-0 break-words">
                            ปี {academicYearText}
                        </span>
                    </div>
                }
            />
            <div className="max-w-4xl mx-auto relative z-10 px-4 sm:px-6 lg:px-8 py-6 space-y-4">
                <DashboardHeader
                    teacherName={teacherName}
                    schoolName={schoolName}
                    subtitle={
                        isClassTeacher
                            ? USER_ROLE_LABELS["class_teacher"]
                            : USER_ROLE_LABELS["school_admin"]
                    }
                    stats={buildTeacherStats(
                        studentCount,
                        teacher.advisoryClass,
                        teacher.projectRole,
                        isClassTeacher,
                    )}
                />
                <DashboardActionList
                    userRole={userRole}
                    studentCount={studentCount}
                    isPrimary={session.user.isPrimary}
                />
            </div>
        </>
    );
}
