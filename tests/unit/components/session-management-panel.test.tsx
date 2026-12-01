// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionManagementPanel } from "@/components/settings/SessionManagementPanel";
import { revokeOtherSessions } from "@/lib/actions/session-management.actions";
import { toast } from "sonner";
import type { ManagedSession } from "@/types/profile.types";

vi.mock("@/lib/actions/session-management.actions", () => ({
    listMySessions: vi.fn(),
    revokeOtherSessions: vi.fn(),
    revokeSessionById: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("SessionManagementPanel", () => {
    it("labels a stored client address as an IP address", () => {
        const html = renderToStaticMarkup(
            <SessionManagementPanel
                initialSessions={[
                    {
                        id: "session-1",
                        createdAt: new Date("2026-06-01T08:00:00.000Z"),
                        expiresAt: new Date("2026-06-02T08:00:00.000Z"),
                        lastActivityAt: new Date("2026-06-01T10:00:00.000Z"),
                        userAgentLabel: "Chrome บนคอมพิวเตอร์",
                        lastIpPrefix: "203.0.113.42",
                        isCurrent: true,
                    },
                ]}
            />,
        );

        expect(html).toContain("IP 203.0.113.42");
        expect(html).not.toContain("เครือข่าย 203.0.113.42");
    });

    it("keeps both rows and restores controls after a failed revocation request", async () => {
        const request = Promise.withResolvers<Awaited<ReturnType<typeof revokeOtherSessions>>>();
        vi.mocked(revokeOtherSessions).mockReturnValue(request.promise);
        const now = new Date("2026-06-01T08:00:00.000Z");
        const current: ManagedSession = {
            id: "current", createdAt: now, expiresAt: now, lastActivityAt: now,
            userAgentLabel: "Chrome บนคอมพิวเตอร์", lastIpPrefix: null, isCurrent: true,
        };
        const other: ManagedSession = {
            ...current, id: "other", userAgentLabel: "Chrome บนมือถือ", isCurrent: false,
        };
        render(<SessionManagementPanel initialSessions={[current, other]} />);
        const revoke = screen.getByRole<HTMLButtonElement>("button", { name: "ออกจากระบบอุปกรณ์อื่น" });
        expect(screen.getByText("เครื่องนี้")).toBeTruthy();
        expect(screen.getAllByRole("button", { name: "ออกจากระบบ" })).toHaveLength(1);
        fireEvent.click(revoke);
        expect(revoke.disabled).toBe(true);
        expect(screen.getByRole("status").textContent).toContain("กำลังอัปเดต");

        request.reject(new Error("Network failure"));
        await waitFor(() => expect(revoke.disabled).toBe(false));
        expect(toast.error).toHaveBeenCalledOnce();
        expect(screen.getByText("Chrome บนมือถือ")).toBeTruthy();
    });
});
