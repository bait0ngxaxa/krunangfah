// @vitest-environment jsdom

import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Navbar } from "@/components/layout/Navbar";
import { NavbarFallback } from "@/components/layout/NavbarFallback";
import { NavbarWrapper } from "@/components/layout/NavbarWrapper";

const navigation = vi.hoisted(() => ({
    pathname: "/admin/system",
    hasStudents: vi.fn(),
}));

vi.mock("next/navigation", () => ({
    usePathname: () => navigation.pathname,
}));

vi.mock("@/lib/actions/navbar.actions", () => ({
    hasStudents: navigation.hasStudents,
}));

vi.mock("next/link", () => ({
    default: ({
        children,
        href,
        prefetch: _prefetch,
        ...props
    }: { children: ReactNode; href: string } & Record<string, unknown>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
}));

vi.mock("next/image", () => ({
    default: ({
        fill: _fill,
        priority: _priority,
        ...props
    }: ComponentProps<"img"> & { fill?: boolean; priority?: boolean }) => (
        <img {...props} />
    ),
}));

function renderNavbar(pathname = "/admin/system"): void {
    navigation.pathname = pathname;
    render(<Navbar hasStudents />);
}

describe("Navbar responsive navigation", () => {
    beforeEach(() => {
        navigation.pathname = "/admin/system";
        navigation.hasStudents.mockReset();
    });

    it("updates the reserved height as the bottom navigation resizes and clears it on detail routes", () => {
        navigation.pathname = "/dashboard";
        const getBounds = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect")
            .mockReturnValue(new DOMRect(0, 0, 320, 76));
        let resize: (() => void) | undefined;
        const disconnect = vi.fn();
        vi.stubGlobal("ResizeObserver", class {
            constructor(callback: () => void) { resize = callback; }
            observe = vi.fn();
            disconnect = disconnect;
        });

        const property = "--mobile-nav-measured-height";
        const style = document.documentElement.style;
        try {
            const { rerender } = render(<Navbar hasStudents />);
            expect(style.getPropertyValue(property)).toBe("76px");
            getBounds.mockReturnValue(new DOMRect(0, 0, 320, 140));
            resize?.();
            expect(style.getPropertyValue(property)).toBe("140px");

            navigation.pathname = "/students/student-1";
            rerender(<Navbar hasStudents />);
            expect(disconnect).toHaveBeenCalledOnce();
            expect(style.getPropertyValue(property)).toBe("");
        } finally {
            cleanup();
            getBounds.mockRestore();
            vi.unstubAllGlobals();
        }
    });

    it.each([
        [{ status: "success", data: true }, ["หน้าหลัก", "นักเรียนของฉัน", "สรุปข้อมูล", "ตั้งค่าบัญชี"], false],
        [{ status: "empty", data: false }, ["หน้าหลัก", "ตั้งค่าบัญชี"], false],
        [{ status: "transient_error", requestId: "request-1" }, ["หน้าหลัก", "นักเรียนของฉัน", "สรุปข้อมูล", "ตั้งค่าบัญชี"], true],
    ])("shares navigation availability for query result %j", async (result, labels, error) => {
        navigation.pathname = "/dashboard";
        navigation.hasStudents.mockResolvedValue(result);
        render(await NavbarWrapper());

        const desktop = within(screen.getByRole("navigation", { name: "เมนูหลัก" }));
        const mobile = within(screen.getByRole("navigation", { name: "เมนูนำทางด้านล่าง" }));
        expect(desktop.getAllByRole("link").slice(1).map((link) => link.textContent)).toEqual(labels);
        expect(mobile.getAllByRole("link").map((link) => link.textContent)).toEqual(labels);
        expect(screen.queryByRole("status")?.textContent).toBe(
            error ? "โหลดสถานะข้อมูลไม่สำเร็จ" : undefined,
        );
        expect(navigation.hasStudents).toHaveBeenCalledTimes(1);
    });

    it("keeps the desktop student destination active on a detail route without mobile bottom links", () => {
        renderNavbar("/students/synthetic-id");
        const desktop = within(screen.getByRole("navigation", { name: "เมนูหลัก" }));
        expect(desktop.getByRole("link", { current: "page" }).getAttribute("href")).toBe("/students");
        expect(screen.getByText("ข้อมูลนักเรียน")).toBeTruthy();
        expect(screen.queryByRole("navigation", { name: "เมนูนำทางด้านล่าง" })).toBeNull();
    });

    it("shows focused route context during loading without offering any enabled destinations", () => {
        navigation.pathname = "/students/synthetic-id/help/start";
        render(<NavbarFallback />);
        expect(screen.getByRole("status", { name: "กำลังโหลดแถบนำทาง" })).toBeTruthy();
        expect(screen.getByText("กิจกรรมช่วยเหลือนักเรียน")).toBeTruthy();
        expect(screen.queryByRole("link")).toBeNull();
        expect(screen.queryByRole("button")).toBeNull();
    });

    it.each([
        ["เมนูหลัก", 16],
        ["เมนูนำทางด้านล่าง", 20],
    ])("keeps the primary links and decorative compact icons in %s", (label, size) => {
        renderNavbar("/dashboard");

        const nav = within(screen.getByRole("navigation", { name: label }));
        const expected = [
            ["หน้าหลัก", "/dashboard", "home"],
            ["นักเรียนของฉัน", "/students", "students"],
            ["สรุปข้อมูล", "/analytics", "analytics"],
            ["ตั้งค่าบัญชี", "/settings", "settings"],
        ];
        for (const [name, href, icon] of expected) {
            const link = nav.getByRole("link", { name, exact: true });
            expect(link.getAttribute("href")).toBe(href);
            const mark = link.querySelector<HTMLElement>('span[aria-hidden="true"]');
            expect(mark?.style.maskImage).toContain("/assets/icons/compact/" + icon + ".svg");
            expect(mark?.style.width).toBe(size + "px");
            expect(mark?.style.height).toBe(size + "px");
        }
        expect(nav.getByRole("link", { current: "page" }).textContent).toBe("หน้าหลัก");
    });

    it("shows path context without a role-based management menu", () => {
        renderNavbar("/admin/data-management");

        expect(
            screen.queryByRole("button", { name: "การจัดการ" }),
        ).toBeNull();
        expect(screen.getAllByText("ศูนย์ดูแลระบบ").length).toBeGreaterThan(0);
        expect(screen.queryByRole("link", { name: "จัดการครู" })).toBeNull();

        cleanup();
        renderNavbar("/teachers/add");
        expect(screen.getAllByText("จัดการครู").length).toBeGreaterThan(0);
    });

    it("places logout inside the desktop account dropdown", async () => {
        const user = userEvent.setup();
        renderNavbar();

        expect(screen.queryByRole("button", { name: "ออกจากระบบ" })).toBeNull();

        await user.click(
            screen.getByRole("button", { name: "เปิดเมนูบัญชี" }),
        );

        const accountPopup = screen.getByRole("group", {
            name: "เมนูบัญชีผู้ใช้",
        });
        const logoutButton = screen.getByRole("button", {
            name: "ออกจากระบบ",
        });

        expect(accountPopup).toBeTruthy();
        expect(accountPopup.className).toContain("rounded-2xl");
        expect(logoutButton.className).toContain("w-full");
    });

    it("dismisses the disclosure with Escape, restores focus and skips hidden logout", async () => {
        const user = userEvent.setup();
        renderNavbar("/dashboard");

        const trigger = screen.getByRole("button", { name: "เปิดเมนูบัญชี" });
        await user.click(trigger);
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
        await user.tab();
        expect(document.activeElement).toBe(screen.getByRole("button", { name: "ออกจากระบบ" }));

        await user.keyboard("{Escape}");
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(trigger);
        expect(screen.queryByRole("button", { name: "ออกจากระบบ" })).toBeNull();
        await user.tab();
        expect(document.activeElement).toBe(
            within(screen.getByRole("navigation", { name: "เมนูนำทางด้านล่าง" }))
                .getByRole("link", { name: "หน้าหลัก" }),
        );
    });

    it("dismisses the account popup on outside interaction and route changes", async () => {
        const user = userEvent.setup();
        navigation.pathname = "/dashboard";
        const { rerender } = render(<Navbar hasStudents />);
        const trigger = screen.getByRole("button", { name: "เปิดเมนูบัญชี" });
        await user.click(trigger);
        await user.click(document.body);
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        await user.click(trigger);
        navigation.pathname = "/students/import";
        rerender(<Navbar hasStudents />);
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(screen.getByText("นำเข้าข้อมูลนักเรียน")).toBeTruthy();
        expect(screen.queryByRole("navigation", { name: "เมนูนำทางด้านล่าง" })).toBeNull();
    });

    it("dismisses the account popup when browser history changes only the query", async () => {
        const user = userEvent.setup();
        renderNavbar("/students");
        const trigger = screen.getByRole("button", { name: "เปิดเมนูบัญชี" });
        await user.click(trigger);
        await user.tab();
        expect(document.activeElement).toBe(screen.getByRole("button", { name: "ออกจากระบบ" }));

        act(() => {
            window.dispatchEvent(new PopStateEvent("popstate"));
        });

        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(trigger);
    });

    it("uses the existing sign-out endpoint once while the same request is pending", async () => {
        const fetch = vi.fn(() => new Promise<Response>(() => {}));
        vi.stubGlobal("fetch", fetch);
        try {
            const user = userEvent.setup();
            renderNavbar("/students/import");
            const trigger = screen.getByRole("button", { name: "เปิดเมนูบัญชี" });
            await user.click(trigger);
            await user.click(screen.getByRole("button", { name: "ออกจากระบบ" }));
            await user.keyboard("{Escape}");
            await user.click(trigger);
            const busy = screen.getByRole("button", { name: "กำลังออกจากระบบ…" });
            expect(busy.hasAttribute("disabled")).toBe(true);
            await user.click(busy);
            expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/auth/signout", { method: "POST" });
        } finally {
            vi.unstubAllGlobals();
        }
    });
});
