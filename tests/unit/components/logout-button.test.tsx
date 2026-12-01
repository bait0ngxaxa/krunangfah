// @vitest-environment jsdom

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LogoutButton } from "@/components/auth/LogoutButton";

const { showError } = vi.hoisted(() => ({ showError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: showError } }));

function mockNavigation() {
    const assign = vi.fn();
    const location = { assign, set href(destination: string) { assign(destination); } };
    vi.stubGlobal("window", Object.create(window, { location: { value: location } }));
    return assign;
}

describe("LogoutButton", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.clearAllMocks();
    });

    it("checks the signout response before navigating and lets the user retry", async () => {
        const fetchSignout = vi.fn()
            .mockResolvedValueOnce(new Response(null, { status: 503 }))
            .mockResolvedValueOnce(Response.json({ success: true }));
        vi.stubGlobal("fetch", fetchSignout);
        const navigate = mockNavigation();
        render(<LogoutButton variant="navbar-dropdown" />);
        const button = screen.getByRole("button", { name: "ออกจากระบบ" });

        await act(async () => { fireEvent.click(button); });
        expect(navigate).not.toHaveBeenCalled();
        expect(button).toHaveProperty("disabled", false);
        expect(showError).toHaveBeenCalledWith(expect.stringContaining("ลองออกจากระบบอีกครั้ง"), expect.any(Object));

        fireEvent.click(button);
        await waitFor(() => expect(navigate).toHaveBeenCalledExactlyOnceWith("/"));
        expect(fetchSignout).toHaveBeenCalledTimes(2);
    });

    it.each([
        ["ก่อนส่งคำขอ", () => Promise.reject(new TypeError("Network unavailable"))],
        ["ระหว่างอ่านผลหลังได้รับ headers", () => Promise.resolve(new Response(new ReadableStream({
            start(controller) { controller.error(new TypeError("Connection lost")); },
        })))],
        ["เมื่อได้รับ HTML แทนคำยืนยัน", () => Promise.resolve(new Response("<html></html>"))],
        ["เมื่อไม่ได้รับคำยืนยัน", () => Promise.resolve(Response.json({ success: false }))],
    ])("shows an unconfirmed result %s", async (_scenario, response) => {
        vi.stubGlobal("fetch", vi.fn(response));
        const navigate = mockNavigation();
        render(<LogoutButton variant="navbar" />);
        const button = screen.getByRole("button", { name: "ออกจากระบบ" });

        await act(async () => { fireEvent.click(button); });

        expect(navigate).not.toHaveBeenCalled();
        expect(button).toHaveProperty("disabled", false);
        expect(button.getAttribute("aria-busy")).toBe("false");
        expect(showError).toHaveBeenCalledWith(expect.stringContaining("ยังยืนยันการออกจากระบบไม่ได้"), expect.any(Object));
    });

    it("keeps a single request in flight and navigates after confirmation", async () => {
        let confirm: (value: Response) => void = () => { throw new Error("No request"); };
        const fetchSignout = vi.fn(() => new Promise<Response>((resolve) => { confirm = resolve; }));
        vi.stubGlobal("fetch", fetchSignout);
        const navigate = mockNavigation();
        render(<LogoutButton />);
        const button = screen.getByRole("button", { name: "ออกจากระบบ" });

        act(() => {
            button.click();
            button.click();
        });

        expect(fetchSignout).toHaveBeenCalledExactlyOnceWith("/api/auth/signout", { method: "POST", redirect: "error" });
        expect(button).toHaveProperty("disabled", true);
        expect(button.getAttribute("aria-busy")).toBe("true");
        expect(navigate).not.toHaveBeenCalled();

        await act(async () => { confirm(Response.json({ success: true })); });
        expect(navigate).toHaveBeenCalledExactlyOnceWith("/");
        expect(button).toHaveProperty("disabled", false);
        expect(showError).not.toHaveBeenCalled();
    });
});
