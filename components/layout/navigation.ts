import {
    GraduationCap,
    School,
    ShieldCheck,
    UserPlus,
    type LucideIcon,
} from "lucide-react";
import type { CompactIconName } from "@/lib/constants/brand-icons";

export interface NavigationLink {
    href: string;
    label: string;
    icon: CompactIconName;
    requiresStudents?: boolean;
}

interface NavigationContext {
    path: string;
    label: string;
    icon: LucideIcon;
}

export const primaryNavLinks: readonly NavigationLink[] = [
    { href: "/dashboard", label: "หน้าหลัก", icon: "home" },
    {
        href: "/students",
        label: "นักเรียนของฉัน",
        icon: "students",
        requiresStudents: true,
    },
    {
        href: "/analytics",
        label: "สรุปข้อมูล",
        icon: "analytics",
        requiresStudents: true,
    },
    { href: "/settings", label: "ตั้งค่าบัญชี", icon: "settings" },
];

const navigationContexts: readonly NavigationContext[] = [
    { path: "/admin", label: "ศูนย์ดูแลระบบ", icon: ShieldCheck },
    { path: "/teachers/add", label: "จัดการครู", icon: UserPlus },
    { path: "/teachers/skill", label: "พัฒนาทักษะ", icon: GraduationCap },
    { path: "/teachers", label: "ส่วนของครู", icon: GraduationCap },
    { path: "/school", label: "จัดการโรงเรียน", icon: School },
];

export function matchesPath(pathname: string | null, path: string): boolean {
    return pathname === path || pathname?.startsWith(`${path}/`) === true;
}

export function getNavigationContext(
    pathname: string | null,
): NavigationContext | null {
    return (
        navigationContexts.find((context) =>
            matchesPath(pathname, context.path),
        ) ?? null
    );
}

type ShellRoute =
    | { mode: "root" }
    | { mode: "detail" | "focused"; label: string }
    | { mode: "redirect" | "unknown" };

const managementScreens = new Set([
    "/teachers/add", "/teachers/skill", "/school/classes", "/admin/system", "/admin/invites",
]);

const careRoutes = new Map([
    ["help", "ช่วยเหลือนักเรียน"],
    ["help/conversation", "หลักการพูดคุยกับนักเรียน"],
    ["help/guidelines", "หลักการใช้ใบงาน"],
    ["help/start", "กิจกรรมช่วยเหลือนักเรียน"],
    ["help/start/assessment", "แบบประเมินกิจกรรม"],
    ["help/start/encouragement", "ให้กำลังใจ"],
]);

export function getShellRoute(pathname: string | null): ShellRoute {
    const path = pathname?.replace(/\/$/, "") ?? "";
    if (primaryNavLinks.some((link) => link.href === path)) {
        return { mode: "root" };
    }

    if (path === "/students/import") {
        return { mode: "focused", label: "นำเข้าข้อมูลนักเรียน" };
    }
    if (path === "/admin/users" || path === "/admin/data-management") {
        return { mode: "redirect" };
    }
    if (managementScreens.has(path)) {
        const context = getNavigationContext(path);
        if (context) return { mode: "detail", label: context.label };
    }

    const [, section, studentId, ...workflow] = path.split("/");
    if (section === "students" && studentId && studentId !== "import") {
        if (!workflow.length) return { mode: "detail", label: "ข้อมูลนักเรียน" };
        const label = careRoutes.get(workflow.join("/"));
        if (label) return { mode: "focused", label };
    }

    return { mode: "unknown" };
}
