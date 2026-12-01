// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SystemOperationsCenter } from "@/components/admin/system/SystemOperationsCenter";
import type { SystemEntityResult, SystemSearchResult } from "@/lib/actions/system-admin/types";
import type { QueryResult } from "@/lib/actions/query-result";

const { search } = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/lib/actions/system-admin.actions", () => ({ searchSystemAdminEntities: search }));
vi.mock("@/components/admin/system/SystemDetailPanel", () => ({
    SystemDetailPanel: ({
        entity, onEntityUpdated, onEntityRemoved, onRefreshSearch,
    }: {
        entity: SystemEntityResult | null;
        onEntityUpdated: (value: SystemEntityResult) => void;
        onEntityRemoved: (value: SystemEntityResult) => void;
        onRefreshSearch: () => Promise<unknown>;
    }) => entity?.type === "school" ? (
        <div>
            <h3>{entity.name}</h3>
            <button onClick={async () => onEntityUpdated(await update.promise)}>บันทึก</button>
            <button onClick={async () => { await removal.promise; onEntityRemoved(entity); }}>ลบ</button>
            <button onClick={() => void onRefreshSearch()}>โหลดซ้ำ</button>
        </div>
    ) : null,
}));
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
const [school] = match.data.schools;
const otherSchool = { ...school, id: "other", name: "โรงเรียนแห่งที่สอง" };
const renamedSchool = { ...school, name: "โรงเรียนเปลี่ยนชื่อ" };
const firstUrl = "/admin/system?q=ตัวอย่าง&entityType=school";
const nextUrl = "/admin/system?q=แห่งที่สอง&entityType=school";
let update: ReturnType<typeof Promise.withResolvers<SystemEntityResult>>;
let removal: ReturnType<typeof Promise.withResolvers<void>>;

function schools(...items: typeof school[]): QueryResult<SystemSearchResult> {
    return { status: "success", data: { schools: items, staffs: [], students: [] } };
}

async function startSchoolOperation(action: "บันทึก" | "ลบ" | "โหลดซ้ำ") {
    update = Promise.withResolvers<SystemEntityResult>();
    removal = Promise.withResolvers<void>();
    search.mockResolvedValue(schools(school, otherSchool));
    window.history.replaceState(null, "", firstUrl);
    const view = render(<SystemOperationsCenter />);
    fireEvent.click(await screen.findByRole("button", { name: /โรงเรียนตัวอย่าง/ }));
    fireEvent.click(screen.getByRole("button", { name: action }));
    return view;
}

describe("System Operations search URL", () => {
    beforeEach(() => {
        vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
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

    it.each(["บันทึก", "ลบ"] as const)("keeps the second selection when the first entity finishes: %s", async (action) => {
        await startSchoolOperation(action);
        fireEvent.click(screen.getByRole("button", { name: /โรงเรียนแห่งที่สอง/ }));
        await act(async () => {
            if (action === "บันทึก") update.resolve(renamedSchool);
            else removal.resolve();
        });
        expect(screen.getByRole("heading", { name: otherSchool.name })).toBeDefined();
        expect(screen.queryByRole("heading", { name: renamedSchool.name })).toBeNull();
    });

    it.each([nextUrl, "/admin/system", "/admin/system?q=ตัวอย่าง&entityType=student"])(
        "ignores an edit callback from an obsolete context when navigating to %s", async (url) => {
            const view = await startSchoolOperation("บันทึก");
            search.mockResolvedValue(schools(otherSchool));
            window.history.replaceState(null, "", url);
            view.rerender(<SystemOperationsCenter />);
            if (url !== "/admin/system") {
                fireEvent.click(await screen.findByRole("button", { name: /โรงเรียนแห่งที่สอง/ }));
            }
            await act(async () => { update.resolve(renamedSchool); });
            expect(screen.queryByRole("heading", { name: renamedSchool.name })).toBeNull();
            expect(screen.queryByRole("button", { name: /โรงเรียนตัวอย่าง/ })).toBeNull();
            if (url !== "/admin/system") {
                expect(screen.getByRole("heading", { name: otherSchool.name })).toBeDefined();
            }
        },
    );

    it("discards a refresh from the previous visit to A across A → B → A", async () => {
        const previous = Promise.withResolvers<QueryResult<SystemSearchResult>>();
        search.mockResolvedValueOnce(match).mockReturnValueOnce(previous.promise);
        const view = await startSchoolOperation("โหลดซ้ำ");
        search.mockResolvedValue(schools(otherSchool));
        for (const url of [nextUrl, firstUrl]) {
            window.history.replaceState(null, "", url);
            view.rerender(<SystemOperationsCenter />);
            await screen.findByRole("button", { name: /โรงเรียนแห่งที่สอง/ });
        }
        await act(async () => { previous.resolve(schools(renamedSchool)); });
        expect(screen.getByRole("button", { name: /โรงเรียนแห่งที่สอง/ })).toBeDefined();
        expect(screen.queryByRole("button", { name: /โรงเรียนเปลี่ยนชื่อ/ })).toBeNull();
    });

    it("keeps newer results and selection when an overlapping refresh fails last", async () => {
        const stale = Promise.withResolvers<QueryResult<SystemSearchResult>>();
        const current = Promise.withResolvers<QueryResult<SystemSearchResult>>();
        search.mockResolvedValueOnce(match).mockReturnValueOnce(stale.promise).mockReturnValueOnce(current.promise);
        await startSchoolOperation("โหลดซ้ำ");
        fireEvent.click(screen.getByRole("button", { name: "โหลดซ้ำ" }));
        await act(async () => { current.resolve(schools(renamedSchool)); });
        expect(screen.getByRole("heading", { name: renamedSchool.name })).toBeDefined();
        await act(async () => { stale.resolve({ status: "transient_error", requestId: "obsolete" }); });
        expect(screen.getByRole("button", { name: /โรงเรียนเปลี่ยนชื่อ/ })).toBeDefined();
        expect(screen.getByRole("heading", { name: renamedSchool.name })).toBeDefined();
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("retries the committed search after a current failure even with an edited draft", async () => {
        search.mockResolvedValueOnce({ status: "transient_error", requestId: "current-error" })
            .mockResolvedValueOnce(match);
        window.history.replaceState(null, "", firstUrl);
        render(<SystemOperationsCenter />);
        expect((await screen.findByRole("alert")).textContent).toContain("current-error");
        fireEvent.change(screen.getByRole("searchbox"), { target: { value: "draft" } });
        fireEvent.click(screen.getByRole("button", { name: "โหลดข้อมูลอีกครั้ง" }));
        expect(await screen.findByRole("button", { name: /โรงเรียนตัวอย่าง/ })).toBeDefined();
        expect(screen.getByRole("searchbox")).toHaveProperty("value", "draft");
        expect(search).toHaveBeenLastCalledWith({ query: "ตัวอย่าง", entityType: "school" });
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("drops an edited entity that no longer matches the authoritative search", async () => {
        await startSchoolOperation("บันทึก");
        search.mockResolvedValue(schools(otherSchool));
        await act(async () => { update.resolve(renamedSchool); });
        expect(screen.getByRole("button", { name: /โรงเรียนแห่งที่สอง/ })).toBeDefined();
        expect(screen.queryByRole("button", { name: /โรงเรียนตัวอย่าง|โรงเรียนเปลี่ยนชื่อ/ })).toBeNull();
        expect(screen.queryByRole("heading", { name: renamedSchool.name })).toBeNull();
    });

    it("keeps the edited entity selected when the refreshed result still matches", async () => {
        await startSchoolOperation("บันทึก");
        search.mockResolvedValue(schools(renamedSchool, otherSchool));
        await act(async () => { update.resolve(renamedSchool); });
        expect(screen.getByRole("heading", { name: renamedSchool.name })).toBeDefined();
        expect(screen.getByRole("button", { name: /โรงเรียนเปลี่ยนชื่อ/, pressed: true })).toBeDefined();
    });
});
