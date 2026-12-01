// @vitest-environment jsdom

import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SystemOperationsCenter } from "@/components/admin/system/SystemOperationsCenter";
import type { SystemSearchResult } from "@/lib/actions/system-admin/types";
import type { QueryResult } from "@/lib/actions/query-result";

const { search } = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/lib/actions/system-admin.actions", () => ({ searchSystemAdminEntities: search }));
vi.mock("@/components/admin/system/SystemDetailPanel", () => ({ SystemDetailPanel: () => null }));
vi.mock("@/components/admin/system/SystemEventPanel", () => ({ SystemEventPanel: () => null }));
vi.mock("next/navigation", () => ({
    useRouter: () => ({}),
    usePathname: () => window.location.pathname,
    useSearchParams: () => new URLSearchParams(window.location.search),
}));

const match: QueryResult<SystemSearchResult> = {
    status: "success",
    data: {
        schools: [{
            type: "school", id: "fixture", name: "โรงเรียนตัวอย่าง", province: null,
            updatedAt: new Date(0), disabledAt: null, isTestData: true, userCount: 0, studentCount: 0,
        }],
        staffs: [], students: [],
    },
};

describe("System Operations search URL", () => {
    afterEach(() => {
        search.mockReset();
        window.history.replaceState(null, "", "/");
    });

    it("resets the controls and results when history returns to an empty search", async () => {
        search.mockResolvedValue(match);
        window.history.replaceState(null, "", "/admin/system?q=ตัวอย่าง&entityType=school");
        const view = render(<SystemOperationsCenter />);
        await screen.findByRole("button", { name: /โรงเรียนตัวอย่าง/ });

        window.history.replaceState(null, "", "/admin/system");
        view.rerender(<SystemOperationsCenter />);

        expect(screen.getByRole("searchbox", { name: "ค้นหาข้อมูล" })).toHaveProperty("value", "");
        expect(screen.getByRole("radio", { name: "ทั้งหมด" })).toHaveProperty("checked", true);
        expect(screen.queryByRole("button", { name: /โรงเรียนตัวอย่าง/ })).toBeNull();
        expect(search).toHaveBeenCalledExactlyOnceWith({ query: "ตัวอย่าง", entityType: "school" });
    });

    it("ignores a result that completes after the URL has changed", async () => {
        const previous = Promise.withResolvers<QueryResult<SystemSearchResult>>();
        search.mockReturnValueOnce(previous.promise);
        window.history.replaceState(null, "", "/admin/system?q=ตัวอย่าง&entityType=school");
        const view = render(<SystemOperationsCenter />);

        window.history.replaceState(null, "", "/admin/system?q=พ&entityType=invalid");
        view.rerender(<SystemOperationsCenter />);
        await act(async () => { previous.resolve(match); });

        expect(screen.getByRole("searchbox", { name: "ค้นหาข้อมูล" })).toHaveProperty("value", "พ");
        expect(screen.getByRole("radio", { name: "ทั้งหมด" })).toHaveProperty("checked", true);
        expect(screen.queryByRole("button", { name: /โรงเรียนตัวอย่าง/ })).toBeNull();
        expect(search).toHaveBeenCalledTimes(1);
    });
});
