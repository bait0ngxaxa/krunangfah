"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { BrandIcon } from "@/components/ui/BrandIcon";
import { NavbarGreenBar } from "./NavbarGreenBar";
import {
    getNavigationContext,
    getShellRoute,
    matchesPath,
    primaryNavLinks,
    type NavigationLink,
} from "./navigation";

interface NavbarProps {
    hasStudents: boolean;
    hasQueryError?: boolean;
}

const navQueryError = "โหลดสถานะข้อมูลไม่สำเร็จ";

export function Navbar({
    hasStudents,
    hasQueryError = false,
}: NavbarProps): React.ReactElement {
    const pathname = usePathname();
    const route = getShellRoute(pathname);
    const [openPath, setOpenPath] = useState<string | null>(null);
    const isAccountMenuOpen = openPath !== null && openPath === pathname;
    if (openPath !== null && openPath !== pathname) setOpenPath(null);

    const accountMenuId = useId();
    const accountMenuRef = useRef<HTMLDivElement>(null);
    const accountMenuButtonRef = useRef<HTMLButtonElement>(null);
    const desktopLinksRef = useRef<HTMLDivElement>(null);
    const mobileNavRef = useRef<HTMLElement>(null);

    const navLinks = primaryNavLinks.filter(
        (link) => !link.requiresStudents || hasStudents,
    );
    const navigationContext = getNavigationContext(pathname);
    const NavigationContextIcon = navigationContext?.icon;
    const isActive = (link: NavigationLink): boolean =>
        matchesPath(pathname, link.href);

    useEffect(() => {
        const nav = mobileNavRef.current;
        if (!nav || typeof ResizeObserver === "undefined") return;

        const rootStyle = document.documentElement.style;
        const updateInset = (): void => {
            rootStyle.setProperty("--mobile-nav-measured-height", `${nav.getBoundingClientRect().height}px`);
        };
        const observer = new ResizeObserver(updateInset);
        observer.observe(nav, { box: "border-box" });
        updateInset();
        return () => {
            observer.disconnect();
            rootStyle.removeProperty("--mobile-nav-measured-height");
        };
    }, [route.mode]);

    useEffect(() => {
        const desktopLinks = desktopLinksRef.current;
        if (!isAccountMenuOpen || !desktopLinks) return;

        const desktop = getComputedStyle(desktopLinks).display !== "none";
        const closeAndRestoreFocus = (): void => {
            setOpenPath(null);
            if (accountMenuRef.current?.contains(document.activeElement)) {
                accountMenuButtonRef.current?.focus();
            }
        };

        const handleEscape = (event: KeyboardEvent): void => {
            if (event.key === "Escape" && !event.defaultPrevented) {
                setOpenPath(null);
                accountMenuButtonRef.current?.focus();
            }
        };
        const handlePointerDown = (event: PointerEvent): void => {
            if (event.target instanceof Node && !accountMenuRef.current?.contains(event.target)) {
                setOpenPath(null);
            }
        };
        const handleResize = (): void => {
            if ((getComputedStyle(desktopLinks).display !== "none") !== desktop) {
                closeAndRestoreFocus();
            }
        };

        document.addEventListener("keydown", handleEscape);
        document.addEventListener("pointerdown", handlePointerDown);
        window.addEventListener("resize", handleResize);
        window.addEventListener("popstate", closeAndRestoreFocus);
        return () => {
            document.removeEventListener("keydown", handleEscape);
            document.removeEventListener("pointerdown", handlePointerDown);
            window.removeEventListener("resize", handleResize);
            window.removeEventListener("popstate", closeAndRestoreFocus);
        };
    }, [isAccountMenuOpen]);

    return (
        <>
            <NavbarGreenBar logoHref="/dashboard" fixed protectedShell>
                {hasQueryError && (
                    <span className="hidden rounded-lg bg-red-50 px-2 py-1 text-xs font-semibold text-red-800 lg:inline">
                        {navQueryError}
                    </span>
                )}
                <div ref={desktopLinksRef} className="ml-4 hidden min-w-0 flex-1 items-center gap-1 lg:ml-8 lg:flex">
                    {navLinks.map((link) => (
                        <Link
                            key={link.href}
                            href={link.href}
                            aria-current={isActive(link) ? "page" : undefined}
                            className={`flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2.5 py-2.5 text-sm font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-on-brand lg:px-3 xl:px-4 ${
                                isActive(link)
                                    ? "bg-surface/25 text-on-brand shadow-sm"
                                    : "text-on-brand hover:bg-surface/15"
                            }`}
                        >
                            <BrandIcon name={link.icon} variant="compact" size={16} />
                            <span className="whitespace-nowrap">{link.label}</span>
                        </Link>
                    ))}

                    {navigationContext && NavigationContextIcon && (
                        <div
                            className="hidden min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-surface/15 px-3 py-2 text-sm font-semibold text-on-brand lg:flex"
                            aria-label={`ส่วนปัจจุบัน: ${navigationContext.label}`}
                            aria-current="page"
                        >
                            <NavigationContextIcon
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                            />
                            <span className="whitespace-nowrap">
                                {navigationContext.label}
                            </span>
                        </div>
                    )}
                </div>

                {"label" in route && (
                    <span className="min-w-0 ps-2 text-sm leading-tight font-semibold text-on-brand lg:hidden">
                        {route.label}
                    </span>
                )}
                <div className="ms-auto flex shrink-0 items-center gap-3 border-l border-transparent pe-2 sm:pe-10 lg:pe-8 xl:pe-16">
                    <div
                        ref={accountMenuRef}
                        className="relative flex h-full items-center"
                        onBlur={(event) => {
                            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
                                setOpenPath(null);
                            }
                        }}
                    >
                        <button
                            ref={accountMenuButtonRef}
                            type="button"
                            onClick={() => {
                                setOpenPath(isAccountMenuOpen ? null : pathname);
                            }}
                            aria-label={
                                isAccountMenuOpen
                                    ? "ปิดเมนูบัญชี"
                                    : "เปิดเมนูบัญชี"
                            }
                            aria-controls={accountMenuId}
                            aria-expanded={isAccountMenuOpen}
                            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg p-1 text-on-brand motion-safe:transition-colors hover:bg-surface/15 focus-visible:outline-2 focus-visible:outline-on-brand"
                        >
                            <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-yellow-200 bg-mascot-backdrop p-1 shadow-sm">
                                <span className="relative h-full w-full">
                                    <Image
                                        src="/image/logout.png"
                                        alt=""
                                        fill
                                        sizes="(max-width: 1024px) 36px, 40px"
                                        className="object-contain object-bottom"
                                    />
                                </span>
                            </span>
                            <ChevronDown
                                className={`h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none ${
                                    isAccountMenuOpen ? "rotate-180" : ""
                                }`}
                                aria-hidden="true"
                            />
                        </button>

                        <div
                            id={accountMenuId}
                            hidden={!isAccountMenuOpen}
                            className="absolute right-0 top-full mt-2 w-56 overflow-hidden rounded-2xl border border-subtle bg-surface text-body shadow-md"
                            aria-label="เมนูบัญชีผู้ใช้"
                            role="group"
                        >
                            <div className="flex items-center gap-3 border-b border-subtle bg-selection/70 px-4 py-3">
                                <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-yellow-200 bg-mascot-backdrop p-1 shadow-sm">
                                    <span className="relative h-full w-full">
                                        <Image
                                            src="/image/logout.png"
                                            alt=""
                                            fill
                                            sizes="36px"
                                            className="object-contain object-bottom"
                                        />
                                    </span>
                                </span>
                                <p className="text-sm font-bold text-accent">
                                    บัญชีผู้ใช้
                                </p>
                            </div>
                            <div className="p-2">
                                <LogoutButton variant="navbar-dropdown" />
                            </div>
                        </div>
                    </div>
                </div>
            </NavbarGreenBar>

            {hasQueryError && (
                <p role="status" className="bg-red-50 px-4 py-1 text-center text-xs font-semibold text-red-800 lg:hidden">
                    {navQueryError}
                </p>
            )}
            {route.mode === "root" && (
                <nav ref={mobileNavRef} aria-label="เมนูนำทางด้านล่าง" className="mobile-bottom-nav flex items-stretch lg:hidden">
                    {navLinks.map((link) => (
                        <Link
                            key={link.href}
                            href={link.href}
                            prefetch={false}
                            aria-current={isActive(link) ? "page" : undefined}
                            className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl px-0.5 pt-1.5 pb-1 text-center text-[0.8125rem] leading-[1.25] [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${
                                isActive(link)
                                    ? "bg-selection font-bold text-accent ring-1 ring-inset ring-control"
                                    : "font-medium text-accent hover:bg-selection"
                            }`}
                        >
                            <BrandIcon name={link.icon} variant="compact" size={20} />
                            <span>{link.label}</span>
                        </Link>
                    ))}
                </nav>
            )}
        </>
    );
}
