"use client";

import { LogOut } from "lucide-react";
import { useRef, useState, type ReactElement } from "react";
import { toast } from "sonner";

interface LogoutButtonProps {
    variant?: "default" | "navbar" | "navbar-dropdown";
    tabIndex?: number;
}

export function LogoutButton({ variant = "default", tabIndex }: LogoutButtonProps): ReactElement {
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const requestPending = useRef(false);

    const handleLogout = async (): Promise<void> => {
        if (requestPending.current) {
            return;
        }

        requestPending.current = true;
        setIsLoggingOut(true);
        try {
            const response = await fetch("/api/auth/signout", {
                method: "POST",
                redirect: "error",
            });
            const result: unknown = response.ok ? await response.json() : null;
            if (typeof result !== "object" || result === null ||
                !("success" in result) || result.success !== true) {
                throw new Error("Signout was not confirmed");
            }
            window.location.assign("/");
        } catch {
            toast.error("ยังยืนยันการออกจากระบบไม่ได้ กรุณาตรวจสอบการเชื่อมต่อและลองออกจากระบบอีกครั้ง", {
                id: "logout-unconfirmed",
            });
        } finally {
            requestPending.current = false;
            setIsLoggingOut(false);
        }
    };

    if (variant === "navbar") {
        return (
            <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                aria-busy={isLoggingOut}
                tabIndex={tabIndex}
                className="flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold text-white/85 transition-colors duration-200 hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-wait disabled:opacity-70"
            >
                {isLoggingOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}
            </button>
        );
    }

    if (variant === "navbar-dropdown") {
        return (
            <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                aria-busy={isLoggingOut}
                tabIndex={tabIndex}
                className="flex min-h-11 w-full items-center justify-start gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-700 transition-colors duration-150 hover:bg-emerald-50 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-1 disabled:cursor-wait disabled:opacity-70"
            >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                {isLoggingOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}
            </button>
        );
    }

    return (
        <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            aria-busy={isLoggingOut}
            tabIndex={tabIndex}
            className="flex min-h-11 items-center gap-2 rounded-full border border-emerald-200 bg-white px-5 py-2 font-semibold text-emerald-600 shadow-sm shadow-emerald-100/50 transition-base duration-300 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 hover:shadow-md hover:shadow-emerald-200 motion-safe:hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-70"
        >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            {isLoggingOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}
        </button>
    );
}
