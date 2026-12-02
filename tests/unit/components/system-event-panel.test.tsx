// @vitest-environment jsdom

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    buildAuditTimeline,
    DataManagementAuditEventRow,
    EditEventRow,
    SystemEventPanel,
} from "@/components/admin/system/SystemEventPanel";
import type { DataManagementEventItem } from "@/lib/actions/data-management/types";
import { searchSystemAuditTimeline } from "@/lib/actions/system-admin.actions";
import type { SystemAdminEditEventItem, SystemAuditTimelineResponse } from "@/lib/actions/system-admin/types";

vi.mock("@/lib/actions/data-management.actions", () => ({
    listDataManagementEvents: vi.fn(),
}));

vi.mock("@/lib/actions/system-admin.actions", () => ({
    searchSystemAuditTimeline: vi.fn(),
}));

function createEditEvent(): SystemAdminEditEventItem {
    return {
        id: "edit-1",
        action: "EDIT",
        targetType: "student",
        targetId: "student-1",
        reason: "แก้ข้อมูลนำเข้าผิด",
        actorEmail: "system.admin@example.com",
        targetLabel: "สมชาย ใจดี",
        changes: [
            {
                field: "class",
                label: "ห้อง",
                before: "ม.1/1",
                after: "ม.1/2",
            },
        ],
        createdAt: new Date("2026-07-08T09:00:00.000Z"),
    };
}

function createDataManagementEvent(): DataManagementEventItem {
    return {
        id: "data-event-1",
        action: "DISABLE",
        targetType: "student",
        targetId: "student-1",
        reason: "ปิดใช้งานข้อมูลซ้ำ",
        actorUserId: "admin-1",
        actorEmail: "system.admin@example.com",
        targetLabel: "สมชาย ใจดี",
        warnings: [],
        createdAt: new Date("2026-07-08T09:00:00.000Z"),
    };
}

describe("EditEventRow", () => {
    it("stamps the admin email on system edit history rows", () => {
        const html = renderToStaticMarkup(
            <EditEventRow event={createEditEvent()} />,
        );

        expect(html).toContain("ทำรายการโดย system.admin@example.com");
    });

    it("renders detailed before and after values for each changed field", () => {
        const html = renderToStaticMarkup(
            <EditEventRow event={createEditEvent()} />,
        );

        expect(html).toContain("ห้อง");
        expect(html).toContain("จาก ม.1/1");
        expect(html).toContain("เป็น ม.1/2");
    });

    it("renders data-management history with the same action and target header pattern", () => {
        const html = renderToStaticMarkup(
            <DataManagementAuditEventRow event={createDataManagementEvent()} />,
        );

        expect(html).toContain("ปิดใช้งาน: สมชาย ใจดี");
        expect(html).toContain("ทำรายการโดย system.admin@example.com");
        expect(html).toContain("ปิดใช้งานข้อมูลซ้ำ");
    });

    it("merges both audit sources into one chronological timeline", () => {
        const olderEditEvent = createEditEvent();
        const newerDataEvent = {
            ...createDataManagementEvent(),
            createdAt: new Date("2026-07-08T10:00:00.000Z"),
        };
        const newestEditEvent = {
            ...createEditEvent(),
            id: "edit-2",
            createdAt: new Date("2026-07-08T11:00:00.000Z"),
        };

        const timeline = buildAuditTimeline(
            [newerDataEvent],
            [olderEditEvent, newestEditEvent],
        );

        expect(timeline.map((item) => item.event.id)).toEqual([
            "edit-2",
            "data-event-1",
            "edit-1",
        ]);
    });
});

const searchAudit = vi.mocked(searchSystemAuditTimeline);
const failure: SystemAuditTimelineResponse = {
    success: false, message: "ประวัติยังไม่พร้อม", events: [], nextCursor: null,
};
const editEvent = { ...createEditEvent(), targetLabel: "รายการทดสอบเดิม" };
const cursor = { kind: "edit" as const, id: editEvent.id, createdAt: editEvent.createdAt };

function auditPage(targetLabel: string, nextCursor: SystemAuditTimelineResponse["nextCursor"] = null): SystemAuditTimelineResponse {
    return {
        success: true,
        message: "",
        events: [{ kind: "edit", event: { ...editEvent, id: targetLabel, targetLabel } }],
        nextCursor,
    };
}

function findActionableAuditButton(name: string): Promise<HTMLButtonElement> {
    return waitFor(() => {
        const button = screen.getByRole<HTMLButtonElement>("button", { name });
        expect(button.disabled).toBe(false);
        return button;
    });
}

describe("SystemEventPanel retry", () => {
    beforeEach(() => searchAudit.mockReset());

    it("keeps the empty-timeline retry button mounted and prevents same-turn duplicate requests", async () => {
        const retry = Promise.withResolvers<SystemAuditTimelineResponse>();
        searchAudit.mockResolvedValueOnce(failure).mockReturnValueOnce(retry.promise);
        render(<SystemEventPanel />);
        const retryButton = await findActionableAuditButton("โหลดประวัติอีกครั้ง");
        act(() => {
            retryButton.click();
            retryButton.click();
        });
        expect(searchAudit).toHaveBeenCalledTimes(2);
        expect(screen.getByRole("button", { name: "กำลังโหลดประวัติ…", busy: true })).toBe(retryButton);
        expect(retryButton.disabled).toBe(true);
        expect(retryButton.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
        expect(screen.getByRole("button", { name: "ค้นหาประวัติ", busy: false })).toHaveProperty("disabled", true);
        expect(screen.queryByLabelText("กำลังโหลดประวัติรวม")).toBeNull();
        expect(screen.getAllByText(failure.message)).toHaveLength(2);

        await act(async () => retry.resolve(auditPage("รายการที่โหลดใหม่")));
        expect(screen.queryByText(failure.message)).toBeNull();
        expect(screen.queryByRole("button", { name: "กำลังโหลดประวัติ…" })).toBeNull();
        expect(screen.getByText(/รายการที่โหลดใหม่/)).toBeDefined();
        expect(screen.getByRole("button", { name: "ค้นหาประวัติ" })).toHaveProperty("disabled", false);
    });

    it("keeps populated history visible and recovers after an application error and a rejection", async () => {
        const retry = Promise.withResolvers<SystemAuditTimelineResponse>();
        searchAudit.mockResolvedValueOnce(auditPage("รายการทดสอบเดิม", cursor))
            .mockResolvedValueOnce(auditPage("รายการต่อท้าย", cursor))
            .mockResolvedValueOnce(failure)
            .mockReturnValueOnce(retry.promise)
            .mockResolvedValueOnce({ ...failure, message: "ประวัติยังไม่พร้อมในขณะนี้" })
            .mockResolvedValueOnce(auditPage("รายการหลังลองใหม่"));
        render(<SystemEventPanel />);
        fireEvent.click(await findActionableAuditButton("โหลดประวัติเพิ่ม"));
        await screen.findByText(/รายการต่อท้าย/);
        expect(screen.getByText(/รายการทดสอบเดิม/)).toBeDefined();
        expect(searchAudit).toHaveBeenLastCalledWith(expect.objectContaining({ cursor }));
        fireEvent.click(await findActionableAuditButton("โหลดประวัติเพิ่ม"));
        fireEvent.click(await findActionableAuditButton("โหลดประวัติอีกครั้ง"));
        expect(screen.getByText(/รายการทดสอบเดิม/)).toBeDefined();
        expect(screen.getByText(/รายการต่อท้าย/)).toBeDefined();
        expect(screen.getByRole("button", { name: "กำลังโหลดประวัติ…", busy: true })).toHaveProperty("disabled", true);
        expect(screen.getByRole("button", { name: "โหลดประวัติเพิ่ม", busy: false })).toHaveProperty("disabled", true);
        expect(searchAudit).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: undefined }));

        await act(async () => retry.reject(new Error("fixture network failure")));
        expect(screen.getAllByText("โหลดประวัติไม่สำเร็จ กรุณาลองใหม่อีกครั้ง")).toHaveLength(2);
        fireEvent.click(screen.getByRole("button", { name: "โหลดประวัติอีกครั้ง", busy: false }));
        expect(await screen.findAllByText("ประวัติยังไม่พร้อมในขณะนี้")).toHaveLength(2);
        const retryAgain = await findActionableAuditButton("โหลดประวัติอีกครั้ง");
        expect(retryAgain).toHaveProperty("disabled", false);
        fireEvent.click(retryAgain);
        expect(await screen.findByText(/รายการหลังลองใหม่/)).toBeDefined();
        expect(screen.queryByText(/รายการต่อท้าย/)).toBeNull();
        expect(screen.queryByText("ประวัติยังไม่พร้อมในขณะนี้")).toBeNull();
        expect(searchAudit).toHaveBeenCalledTimes(6);
    });

    it("ignores a stale retry success after a newer search fails", async () => {
        const retry = Promise.withResolvers<SystemAuditTimelineResponse>();
        const currentSearch = Promise.withResolvers<SystemAuditTimelineResponse>();
        searchAudit.mockResolvedValueOnce(failure)
            .mockReturnValueOnce(retry.promise)
            .mockReturnValueOnce(currentSearch.promise);
        render(<SystemEventPanel />);
        fireEvent.click(await findActionableAuditButton("โหลดประวัติอีกครั้ง"));
        const query = screen.getByRole("searchbox", { name: "ค้นหาประวัติรวม" });
        fireEvent.change(query, { target: { value: "ขอบเขตใหม่" } });
        const form = query.closest("form");
        if (!form) throw new Error("Audit search form missing");
        fireEvent.submit(form);
        expect(searchAudit).toHaveBeenLastCalledWith(expect.objectContaining({ query: "ขอบเขตใหม่" }));
        expect(screen.queryByRole("button", { name: "กำลังโหลดประวัติ…" })).toBeNull();
        await act(async () => currentSearch.resolve({ ...failure, message: "ค้นหาประวัติใหม่ไม่สำเร็จ" }));
        await act(async () => retry.resolve(auditPage("รายการเก่าไม่ควรแสดง")));
        expect(screen.getAllByText("ค้นหาประวัติใหม่ไม่สำเร็จ")).toHaveLength(2);
        expect(screen.queryByText(/รายการเก่าไม่ควรแสดง/)).toBeNull();
        expect(screen.getByRole("button", { name: "โหลดประวัติอีกครั้ง", busy: false })).toHaveProperty("disabled", false);
    });
});
