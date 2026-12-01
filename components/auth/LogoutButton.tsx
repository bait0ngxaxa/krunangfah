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
            const response = await fetch("/api/auth/signout", { method: "POST" });
            const result: unknown = response.ok && !response.redirected ? await response.json() : null;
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
                className="relative flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold text-slate-900 transition-colors duration-200 enabled:hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-wait disabled:bg-emerald-100 disabled:text-slate-700"
            >
                <LogoutLabel pending={isLoggingOut} />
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
                className="relative flex min-h-11 w-full items-center justify-start gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-700 transition-colors duration-150 enabled:hover:bg-emerald-50 enabled:hover:text-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-wait disabled:bg-emerald-100 disabled:text-slate-700"
            >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <LogoutLabel pending={isLoggingOut} alignStart />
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
            className="relative flex min-h-11 items-center gap-2 rounded-full border border-emerald-200 bg-white px-5 py-2 font-semibold text-emerald-700 shadow-sm shadow-emerald-100/50 transition-base duration-300 enabled:hover:border-emerald-300 enabled:hover:bg-emerald-50 enabled:hover:shadow-md enabled:hover:shadow-emerald-200 motion-safe:enabled:hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-wait disabled:bg-emerald-100 disabled:text-slate-700 disabled:shadow-none"
        >
            <LogOut className={`h-4 w-4 shrink-0 ${isLoggingOut ? "invisible" : ""}`} aria-hidden="true" />
            <LogoutLabel pending={isLoggingOut} />
        </button>
    );
}

function LogoutLabel({ pending, alignStart = false }: { pending: boolean; alignStart?: boolean }): ReactElement {
    return (
        <span className={alignStart ? "relative" : undefined}>
            <span aria-hidden={pending || undefined} className={pending ? "invisible" : undefined}>ออกจากระบบ</span>
            {pending && (
                <span className={`absolute inset-y-0 flex items-center whitespace-nowrap text-xs ${alignStart ? "left-0" : "inset-x-0 justify-center"}`}>
                    กำลังออกจากระบบ…
                </span>
            )}
        </span>
    );
}
