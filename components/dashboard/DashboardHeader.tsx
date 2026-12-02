import Image from "next/image";
import type { ReactElement, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export interface StatItem {
    icon: LucideIcon;
    label: string;
    value: string;
    unit?: string;
    color?: string;
}

interface DashboardHeaderProps {
    teacherName: string;
    schoolName: string;
    subtitle?: string;
    extra?: ReactNode;
    stats?: StatItem[];
    variant?: "teacher" | "system_admin";
}

interface ColorStyle {
    bg: string;
    shadow: string;
    border: string;
}

const COLOR_MAP = {
    yellow: {
        bg: "bg-linear-to-b from-stat-yellow-light to-stat-yellow-mid",
        shadow: "shadow-stat-yellow",
        border: "border-stat-yellow-edge",
    },
    emerald: {
        bg: "bg-linear-to-b from-stat-emerald-light to-stat-emerald-mid",
        shadow: "shadow-stat-emerald",
        border: "border-stat-emerald-edge",
    },
    blue: {
        bg: "bg-linear-to-b from-stat-blue-light to-stat-blue-mid",
        shadow: "shadow-stat-blue",
        border: "border-stat-blue-edge",
    },
    pink: {
        bg: "bg-linear-to-b from-stat-pink-light to-stat-pink-mid",
        shadow: "shadow-stat-pink",
        border: "border-stat-pink-edge",
    },
    purple: {
        bg: "bg-linear-to-b from-stat-purple-light to-stat-purple-mid",
        shadow: "shadow-stat-purple",
        border: "border-stat-purple-edge",
    },
    orange: {
        bg: "bg-linear-to-b from-stat-orange-light to-stat-orange-mid",
        shadow: "shadow-stat-orange",
        border: "border-stat-orange-edge",
    },
} as const;

function getColorStyle(color: string): ColorStyle {
    switch (color) {
        case "yellow":
            return COLOR_MAP.yellow;
        case "emerald":
        case "green":
            return COLOR_MAP.emerald;
        case "blue":
            return COLOR_MAP.blue;
        case "pink":
            return COLOR_MAP.pink;
        case "purple":
            return COLOR_MAP.purple;
        case "orange":
            return COLOR_MAP.orange;
        default:
            return COLOR_MAP.emerald;
    }
}

export function DashboardHeader({
    teacherName,
    schoolName,
    subtitle,
    extra,
    stats,
    variant = "teacher",
}: DashboardHeaderProps): ReactElement {
    const isSystemAdmin = variant === "system_admin";
    const titlePrefix = isSystemAdmin ? "สวัสดี " : "สวัสดี ";
    const titleHighlight = isSystemAdmin
        ? "ผู้ดูแลระบบครูนางฟ้า"
        : "ชั้นเป็นครูนางฟ้า";
    const displayName = isSystemAdmin
        ? teacherName
        : `ครู${teacherName.replace(/^ครู/, "")}`;

    return (
        <div className="relative mb-6 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 sm:flex overflow-hidden rounded-3xl border-2 border-subtle bg-surface p-4 shadow-accent-banner sm:flex-row sm:items-start sm:gap-8 sm:p-7">
            {/* Left Avatar (Big image) */}
            <div className="relative flex size-16 shrink-0 flex-none items-center justify-center overflow-hidden rounded-3xl bg-dashboard-mascot shadow-inner sm:h-[160px] sm:w-[160px]">
                <Image
                    src="/image/dashboard/teacherprofile.png"
                    alt="รูปโปรไฟล์ครู"
                    width={160}
                    height={160}
                    sizes="(min-width: 640px) 160px, 64px"
                    className="h-full w-full object-contain p-2 drop-shadow-md sm:p-3"
                    priority
                />
            </div>

            {/* Right Content */}
            <div className="contents sm:flex sm:w-full sm:min-w-0 sm:flex-1 sm:flex-col sm:pt-2">
                {/* Titles */}
                <div className="min-w-0">
                    <h1 className="break-words pb-1 text-2xl font-extrabold leading-tight sm:text-3xl lg:text-[28px]">
                        <span className="text-heading">{titlePrefix}</span>
                        <span className="text-accent">
                            {titleHighlight}
                        </span>
                    </h1>
                    <h2 className="mb-0.5 break-words text-lg font-bold leading-tight text-heading sm:text-xl lg:text-2xl">
                        {displayName}
                    </h2>
                    <p className="mt-1 flex min-w-0 flex-col items-start text-base font-bold text-heading sm:flex-row sm:items-start sm:gap-4 sm:text-lg">
                        <span className="min-w-0 break-words">{schoolName}</span>
                        {subtitle && (
                            <span className="min-w-0 break-words text-accent">
                                {subtitle}
                            </span>
                        )}
                    </p>
                </div>

                {extra && <div className="col-span-2 mt-2">{extra}</div>}

                {/* Gray Separator Line */}
                <hr className="col-span-2 my-3 w-full border-t-2 border-subtle/80 sm:my-5" />

                {/* Badges / Stats */}
                {stats && stats.length > 0 && (
                    <div className="col-span-2 flex flex-wrap items-stretch gap-3 sm:justify-start">
                        {stats.map((stat) => {
                            const assignedColor =
                                stat.color ??
                                (stat.label === "บทบาท" ? "orange" : "blue");

                            const style = getColorStyle(assignedColor);
                            const Icon = stat.icon;

                            return (
                                <div
                                    key={stat.label}
                                    className={`flex min-w-[min(100%,8rem)] flex-1 flex-col items-center justify-center rounded-2xl border-b-[3px] border-r-2 px-3 py-2.5 sm:w-auto sm:min-w-[140px] sm:flex-none sm:px-4 ${style.bg} ${style.border} ${style.shadow}`}
                                >
                                    <div className="mb-0.5 flex min-w-0 items-center gap-1.5">
                                        <Icon
                                            className="h-3.5 w-3.5 shrink-0 text-heading stroke-[2.5]"
                                            aria-hidden="true"
                                        />
                                        <span className="min-w-0 break-words text-center text-[11px] font-bold leading-tight text-heading">
                                            {stat.label}
                                        </span>
                                    </div>
                                    <span className="min-w-0 max-w-full wrap-anywhere text-center text-sm font-extrabold leading-tight tracking-tight text-heading">
                                        {stat.value}
                                        {stat.unit && ` ${stat.unit}`}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
