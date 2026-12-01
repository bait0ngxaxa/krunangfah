import Link from "next/link";
import Image from "next/image";
import { NavbarGreenBar } from "@/components/layout/NavbarGreenBar";
import { getServerSession } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

export const metadata: Metadata = {
    title: "โครงการครูนางฟ้า - ระบบดูแลช่วยเหลือนักเรียน",
    description:
        "ระบบจัดการข้อมูลและติดตามผลโครงการเพื่อการดูแลนักเรียนอย่างใกล้ชิดและอบอุ่น",
};

export default async function Home() {
    const session = await getServerSession();

    if (session?.user) {
        redirect("/dashboard");
    }

    return (
        <div className="relative flex min-h-dvh flex-col overflow-clip bg-linear-to-b from-sky-300 via-sky-100 to-white lg:h-screen">
            {/* Background image — decorative; no priority because the LCP element is the hero image.
                object-cover in an h-screen box renders it max(100vw, 1400/912 × 100vh) wide, so sizes must
                include the vh term or portrait screens get an upscaled, blurry candidate. */}
            <div className="absolute inset-0">
                <Image
                    src="/image/homepage/rainbow.webp"
                    alt=""
                    fill
                    sizes="max(100vw, 154vh)"
                    className="object-cover object-bottom"
                />
            </div>

            {/* ─── Top Green Navbar ─── */}
            <NavbarGreenBar />

            {/* ─── Main Hero Section ─── */}
            <main
                id="main-content"
                tabIndex={-1}
                className="relative z-10 flex w-full flex-1 flex-col px-6 pt-6 max-lg:landscape:pt-4 sm:px-10 sm:pt-10 lg:px-16 lg:pt-8"
            >
                {/* Mobile/Tablet: Login button at top right */}
                <div className="flex justify-end lg:hidden w-full mb-6 animate-fade-in-down">
                    <Link
                        href="/signin"
                        className="inline-flex items-center justify-center bg-white text-emerald-700 font-bold rounded-full border-2 border-emerald-400 hover:border-emerald-500 hover:bg-emerald-50 transition-base duration-300 active:scale-95 w-32 min-h-11 sm:w-40 sm:min-h-12 text-sm sm:text-base shadow-md"
                    >
                        เข้าสู่ระบบ
                    </Link>
                </div>

                {/* ─── Absolute: เข้าสู่ระบบ button (Desktop) ─── */}
                <div className="hidden lg:block absolute z-30 lg:top-[120px] xl:top-[152px] lg:right-[60px] xl:right-[77px] animate-fade-in-down">
                    <Link
                        href="/signin"
                        className="inline-flex items-center justify-center bg-white text-emerald-700 font-bold rounded-full border-2 border-emerald-400 hover:border-emerald-500 hover:bg-emerald-50 transition-base duration-300 hover:-translate-y-1 lg:w-[180px] lg:h-[60px] xl:w-[232px] xl:h-[73px] lg:text-base xl:text-[1.125rem]"
                        style={{
                            filter: "drop-shadow(0px 4px 10px rgba(0, 0, 0, 0.5))",
                        }}
                    >
                        เข้าสู่ระบบ
                    </Link>
                </div>

                {/* Heading */}
                <div className="flex flex-col items-start mt-2 sm:mt-0 animate-fade-in-left">
                    <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-semibold text-gray-800 leading-tight mb-1 hero-title-depth">
                        ระบบดูแล
                    </h1>
                    <div className="mb-4">
                        <p className="text-xl sm:text-2xl md:text-3xl font-bold text-gray-700 leading-snug subtitle-dimensional">
                            ช่วยเหลือนักเรียน
                        </p>
                    </div>
                </div>

                {/* The illustration takes up space in the document on smaller screens. */}
                <div className="pointer-events-none z-0 flex flex-1 items-center justify-center py-2 animate-fade-in-right animation-delay-200 lg:absolute lg:inset-0 lg:py-0">
                    <div className="relative w-full max-w-[280px] animate-float sm:max-w-[360px] md:max-w-[440px] lg:max-w-[500px] xl:max-w-[560px]">
                        <Image
                            src="/image/homepage/hero.webp"
                            alt="ครูนางฟ้าพานักเรียนบิน"
                            width={860}
                            height={750}
                            className="w-full h-auto object-contain drop-shadow-2xl"
                            sizes="(min-width: 1280px) 560px, (min-width: 1024px) 500px, (min-width: 768px) 440px, (min-width: 640px) 360px, min(280px, calc(100vw - 48px))"
                            preload={false}
                        />
                    </div>
                </div>
            </main>

            {/* ─── Bottom Cloud / Fog Effect ─── */}
            <div className="absolute bottom-0 left-0 right-0 h-32 sm:h-40 bg-linear-to-t from-white/80 via-white/40 to-transparent z-10 pointer-events-none" />

            {/* Subtitle aligned with the main content */}
            <div className="relative z-20 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-10 lg:absolute lg:bottom-6 lg:left-16 lg:p-0">
                <p className="text-sm sm:text-base text-gray-600 font-medium leading-relaxed">
                    เพื่อการดูแลสุขภาพจิตนักเรียน
                </p>
                <p className="text-xs sm:text-sm text-gray-400 font-normal">
                    Angel Teacher Creative Assets
                </p>
            </div>

            {/* Subtle ambient blobs — GPU-accelerated */}
            <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none">
                <div className="absolute top-[30%] left-[5%] w-48 sm:w-64 h-48 sm:h-64 bg-emerald-200 rounded-full glow-blob-k250 sm:glow-blob-k300 opacity-25 animate-pulse will-change-transform" />
                <div className="absolute top-[50%] right-[15%] w-40 sm:w-56 h-40 sm:h-56 bg-teal-100 rounded-full glow-blob-k200 sm:glow-blob-k300 opacity-20 animate-pulse delay-150 will-change-transform" />
                <div className="absolute bottom-[20%] left-[30%] w-56 sm:w-72 h-56 sm:h-72 bg-cyan-100 rounded-full glow-blob-k300 sm:glow-blob-k350 opacity-15 animate-pulse delay-300 will-change-transform" />
            </div>
        </div>
    );
}
