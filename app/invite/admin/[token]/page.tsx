import { XCircle } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { AuthBackgroundImage } from "@/components/auth/AuthBackgroundImage";
import { validateInviteToken } from "@/lib/actions/school-admin-invite.actions";
import { InviteRegisterForm } from "@/components/auth/InviteRegisterForm";
import { NavbarGreenBar } from "@/components/layout/NavbarGreenBar";
import type { InviteRole } from "@/types/school-admin-invite.types";
import type { Metadata } from "next";
import {
    AUTH_CARD_CLASS,
    AUTH_ERROR_CARD_CLASS,
    AUTH_HOME_LINK_CLASS,
    AUTH_PRIMARY_BUTTON_CLASS,
} from "@/components/auth/authStyles";

export const metadata: Metadata = {
    title: "ลงทะเบียน Admin | โครงการครูนางฟ้า",
    description: "สร้างบัญชีเพื่อเข้าใช้งานระบบ",
};

function getRoleLabel(role: InviteRole): string {
    switch (role) {
        case "system_admin":
            return "ผู้ดูแลระบบ";
        case "school_admin":
            return "ครูนางฟ้า(แอดมิน)";
    }
}

interface AdminInvitePageProps {
    params: Promise<{ token: string }>;
}

export default async function AdminInvitePage({
    params,
}: AdminInvitePageProps) {
    const { token } = await params;

    let email: string;
    let role: InviteRole = "school_admin";
    let errorMessage: string | null = null;

    try {
        const result = await validateInviteToken(token);
        email = result.email;
        role = result.role;
    } catch (error) {
        errorMessage =
            error instanceof Error
                ? error.message
                : "ลิงก์ไม่ถูกต้องหรือหมดอายุแล้ว";
        email = "";
    }

    if (errorMessage) {
        return (
            <div className="relative flex min-h-dvh flex-col overflow-x-hidden">
                <AuthBackgroundImage />

                <NavbarGreenBar>
                    <div className="ml-auto pr-6 sm:pr-12 lg:pr-[131px] flex items-center">
                        <Link
                            href="/"
                            className={AUTH_HOME_LINK_CLASS}
                        >
                            หน้าหลัก
                        </Link>
                    </div>
                </NavbarGreenBar>

                <main
                    id="main-content"
                    tabIndex={-1}
                    className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 max-lg:landscape:py-4 pt-8 sm:pt-12 pb-8"
                >
                    <div className={AUTH_ERROR_CARD_CLASS}>
                        <div className="mb-4 flex justify-center">
                            <XCircle
                                className="w-16 h-16 text-red-400"
                                aria-hidden="true"
                            />
                        </div>
                        <h1 className="text-2xl font-bold text-gray-800 mb-3">
                            ลิงก์ไม่ถูกต้อง
                        </h1>
                        <p className="mb-6 break-words text-gray-600">
                            {errorMessage}
                        </p>
                        <Link
                            href="/"
                            className={AUTH_PRIMARY_BUTTON_CLASS}
                        >
                            กลับหน้าหลัก
                        </Link>
                    </div>
                </main>
            </div>
        );
    }

    return (
        <div className="relative flex min-h-dvh flex-col overflow-x-hidden">
            {/* Background image — grass/flowers */}
            <AuthBackgroundImage />

            {/* ─── Green Navbar ─── */}
            <NavbarGreenBar>
                {/* หน้าหลัก */}
                <div className="ml-auto pr-6 sm:pr-12 lg:pr-[131px] flex items-center">
                    <Link
                        href="/"
                        className={AUTH_HOME_LINK_CLASS}
                    >
                        หน้าหลัก
                    </Link>
                </div>
            </NavbarGreenBar>

            {/* ─── Content ─── */}
            <main
                id="main-content"
                tabIndex={-1}
                className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 max-lg:landscape:py-4 pt-8 sm:pt-12 pb-8"
            >
                {/* Logo badge */}
                <div className="mb-5 sm:mb-6">
                    <div className="bg-white rounded-2xl shadow-md overflow-hidden inline-flex items-center">
                        <Image
                            src="/image/homepage/icon 1.png"
                            alt="ครูนางฟ้า"
                            width={240}
                            height={90}
                            className="h-20 w-auto object-contain sm:h-24 max-lg:landscape:h-14"
                        />
                    </div>
                </div>

                {/* Info Text */}
                <div className="text-center mb-6">
                    <div className="bg-white/70 backdrop-blur-sm px-6 py-4 rounded-2xl inline-block shadow-sm border border-gray-100">
                        <h1 className="mb-1 break-words text-xl font-bold text-gray-800 sm:text-2xl">
                            สร้างบัญชี {getRoleLabel(role)}
                        </h1>
                        <p className="text-sm font-medium leading-6 text-gray-700">
                            คุณได้รับคำเชิญให้เข้าร่วมระบบ กรุณาตั้งรหัสผ่าน
                        </p>
                    </div>
                </div>

                {/* Form Card */}
                <div className={AUTH_CARD_CLASS}>
                    <InviteRegisterForm
                        token={token}
                        email={email}
                        redirectTo={
                            role === "system_admin"
                                ? "/dashboard"
                                : "/teacher-profile"
                        }
                    />
                </div>
            </main>
        </div>
    );
}
