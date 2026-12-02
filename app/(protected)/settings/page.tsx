import { requireAuth } from "@/lib/auth/session";
import { SecuritySettingsForm } from "@/components/settings/SecuritySettingsForm/SecuritySettingsForm";
import { SessionManagementPanel } from "@/components/settings/SessionManagementPanel";
import { SchoolGeneralInfoForm } from "@/components/settings/SchoolGeneralInfoForm";
import { TeacherGeneralInfoForm } from "@/components/settings/TeacherGeneralInfoForm";
import { listMySessions } from "@/lib/actions/session-management.actions";
import { getMySchoolInfo } from "@/lib/actions/school-info.actions";
import { getMyTeacherGeneralInfo } from "@/lib/actions/teacher-general-info.actions";
import { Building2, Lock, ShieldCheck, UserRoundPen } from "lucide-react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

export const metadata: Metadata = {
    title: "ตั้งค่าบัญชี | ครูนางฟ้า",
    description: "เปลี่ยนรหัสผ่านของคุณ",
};

export default async function SettingsPage() {
    const session = await requireAuth();
    const canEditSchool =
        session.user.role === "school_admin" && session.user.isPrimary === true;
    const [sessionResult, school, teacher] = await Promise.all([
        listMySessions(),
        canEditSchool ? getMySchoolInfo() : Promise.resolve(null),
        getMyTeacherGeneralInfo(),
    ]);
    if (sessionResult.status === "transient_error") {
        return (
            <QueryErrorState
                requestId={sessionResult.requestId}
                message={sessionResult.message}
            />
        );
    }
    if (
        sessionResult.status === "forbidden" ||
        sessionResult.status === "not_found"
    ) {
        redirect("/dashboard");
    }
    const sessions = sessionResult.data;

    return (
        <div className="min-h-screen bg-slate-50 px-4 py-6 sm:py-12">
            <div className="max-w-3xl mx-auto">
                {/* Header */}
                <div className="bg-surface rounded-2xl shadow-sm border-2 border-subtle mb-6 p-4 sm:mb-8 sm:p-6">
                    <h1 className="text-2xl font-bold text-heading">
                        ตั้งค่าบัญชี
                    </h1>
                    <p className="text-body mt-2">
                        จัดการข้อมูลบัญชีและการตั้งค่าที่คุณรับผิดชอบ
                    </p>
                </div>

                {teacher && (
                    <section
                        id="teacher-general-information"
                        className="mb-6 rounded-2xl border-2 border-subtle bg-surface p-4 shadow-sm sm:mb-8 sm:p-8"
                    >
                        <div className="mb-6 flex items-start gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-control bg-surface text-accent">
                                <UserRoundPen className="h-5 w-5" aria-hidden="true" />
                            </div>
                            <div>
                                <h2 className="text-lg font-semibold text-heading">
                                    ข้อมูลทั่วไปของครู
                                </h2>
                                <p className="mt-1 text-sm text-body">
                                    แก้ไขข้อมูลส่วนตัวและบทบาทการทำงาน โดยไม่เปลี่ยนประเภทบัญชีหรือชั้นที่ปรึกษา
                                </p>
                            </div>
                        </div>
                        <TeacherGeneralInfoForm teacher={teacher} />
                    </section>
                )}

                {school && (
                    <section
                        id="school-information"
                        className="mb-6 rounded-2xl border-2 border-subtle bg-surface p-4 shadow-sm sm:mb-8 sm:p-8"
                    >
                        <div className="mb-6 flex items-start gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-control bg-surface text-accent">
                                <Building2 className="h-5 w-5" aria-hidden="true" />
                            </div>
                            <div>
                                <h2 className="text-lg font-semibold text-heading">
                                    ข้อมูลทั่วไปของโรงเรียน
                                </h2>
                                <p className="mt-1 text-sm text-body">
                                    ข้อมูลนี้จะแสดงในหน้าสรุปและส่วนที่อ้างอิงโรงเรียน
                                </p>
                            </div>
                        </div>
                        <SchoolGeneralInfoForm school={school} />
                    </section>
                )}

                {/* Password Change */}
                <div className="bg-surface rounded-2xl shadow-sm border-2 border-subtle p-4 sm:p-8">
                    <div className="flex items-center gap-2 mb-6">
                        <Lock className="w-5 h-5 text-body" />
                        <h2 className="text-lg font-semibold text-heading">
                            เปลี่ยนรหัสผ่าน
                        </h2>
                    </div>
                    <SecuritySettingsForm />
                </div>

                <div className="bg-surface rounded-2xl shadow-sm border-2 border-subtle p-4 mt-6 sm:mt-8 sm:p-8">
                    <div className="flex items-center gap-2 mb-6">
                        <ShieldCheck className="w-5 h-5 text-body" />
                        <h2 className="text-lg font-semibold text-heading">
                            ข้อมูล session
                        </h2>
                    </div>
                    <SessionManagementPanel
                        initialSessions={sessions}
                    />
                </div>
            </div>
        </div>
    );
}
