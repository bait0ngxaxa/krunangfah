// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScheduleDateSection } from "@/components/activity/ActivityWorkspace/components/ScheduleDateSection";
import { ScheduleDateCell } from "@/components/student/activity/ActivityProgressTable/ScheduleDateCell";
import { updateScheduledDate } from "@/lib/actions/activity/mutations";
import {
    formatScheduledDate,
    toScheduledDateBaseline,
    toScheduledDateInputValue,
} from "@/lib/utils/scheduled-date";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/actions/activity/mutations", () => ({ updateScheduledDate: vi.fn() }));

type Result = Awaited<ReturnType<typeof updateScheduledDate>>;
const save = vi.mocked(updateScheduledDate);
const iso = (day: string) => `${day}T00:00:00.000Z`;
const stale = (scheduledDate: string | null): Result => ({
    success: false, code: "STALE_DATA", error: "stale", latest: { scheduledDate },
});
const SAVE = /^บันทึก/;
const CANCEL = /^ยกเลิก/;
const OPEN = /ยังไม่ได้นัดหมาย|เลือกวันนัดหมาย|เปลี่ยนวัน|\d/;
const KEEP = "ใช้วันที่ของฉันต่อ";
const LATEST = "ใช้วันที่ล่าสุดในระบบ";
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const field = () => screen.getByLabelText<HTMLInputElement>("วันนัดหมาย");
const pick = (value: string) => fireEvent.change(field(), { target: { value } });
const thai = (date: string) => formatScheduledDate(date, { day: "numeric", month: "long", year: "numeric" });

afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

const editors: [string, (id: string, date: Date | null, isLocked?: boolean) => ReactElement][] = [
    ["workspace section", (id, date, isLocked = false) => (
        <ScheduleDateSection activityProgressId={id} currentDate={date} status={isLocked ? "locked" : "in_progress"} />
    )],
    ["progress table cell", (id, date, isLocked = false) => (
        <ScheduleDateCell activityProgressId={id} currentDate={date} isLocked={isLocked} />
    )],
];

describe.each(editors)("%s", (_name, editor) => {
    it.each([
        [null, null, ""],
        [new Date(iso("2026-06-01")), iso("2026-06-01"), "2026-06-01"],
        // 20:30 UTC is already the next morning in Thailand.
        [new Date("2026-06-01T20:30:15.123Z"), "2026-06-01T20:30:15.123Z", "2026-06-02"],
    ])("sends the exact saved time %s as the baseline and closes after saving", async (current, baseline, shown) => {
        save.mockResolvedValueOnce({ success: true });
        render(editor("a", current));
        click(OPEN);
        expect(field().value).toBe(shown);
        pick("2026-06-10");
        click(SAVE);
        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
        expect(save).toHaveBeenCalledExactlyOnceWith("a", "2026-06-10", baseline);
        expect(screen.queryByLabelText("วันนัดหมาย", { selector: "input" })).toBeNull();
    });

    it("keeps the draft and first baseline when the page refreshes underneath", async () => {
        const { rerender } = render(editor("a", null));
        click(OPEN);
        pick("2026-06-10");
        rerender(editor("a", new Date(iso("2026-06-20"))));
        expect(field().value).toBe("2026-06-10");
        save.mockResolvedValueOnce(stale(iso("2026-06-20")));
        click(SAVE);

        const notice = await screen.findByRole("alert");
        expect(save).toHaveBeenCalledExactlyOnceWith("a", "2026-06-10", null);
        expect(notice.textContent).toContain(thai(iso("2026-06-20")));
        expect(field().value).toBe("2026-06-10");
        expect(button(SAVE).disabled).toBe(true);
        expect(refresh).not.toHaveBeenCalled();
    });

    it("replaces a newer date only after the teacher keeps theirs and saves again", async () => {
        render(editor("a", null));
        click(OPEN);
        pick("2026-06-10");
        save.mockResolvedValueOnce(stale("2026-06-20T08:15:30.123Z"));
        click(SAVE);
        await screen.findByRole("alert");
        click(KEEP);
        expect(save).toHaveBeenCalledTimes(1);
        save.mockResolvedValueOnce({ success: true });
        click(SAVE);
        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
        expect(save).toHaveBeenLastCalledWith("a", "2026-06-10", "2026-06-20T08:15:30.123Z");
    });

    it("takes the latest date, which becomes the next baseline", async () => {
        render(editor("a", null));
        click(OPEN);
        pick("2026-06-10");
        save.mockResolvedValueOnce(stale(iso("2026-06-20")));
        click(SAVE);
        await screen.findByRole("alert");
        click(LATEST);
        expect(screen.queryByRole("alert")).toBeNull();
        expect(refresh).toHaveBeenCalledTimes(1);
        click(OPEN);
        expect(field().value).toBe("2026-06-20");
        save.mockResolvedValueOnce({ success: true });
        pick("2026-06-21");
        click(SAVE);
        await waitFor(() => expect(save).toHaveBeenLastCalledWith("a", "2026-06-21", iso("2026-06-20")));
    });

    it("follows later refreshes after a save, even back to the earlier date", async () => {
        const first = new Date(iso("2026-06-01"));
        const { rerender } = render(editor("a", first));
        click(OPEN);
        pick("2026-06-10");
        save.mockResolvedValue({ success: true });
        click(SAVE);
        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
        rerender(editor("a", new Date(iso("2026-06-10"))));
        rerender(editor("a", first));
        click(OPEN);
        expect(field().value).toBe("2026-06-01");
    });

    it("recognises its own date after a lost response", async () => {
        render(editor("a", null));
        click(OPEN);
        pick("2026-06-10");
        save.mockRejectedValueOnce(new Error("offline"));
        click(SAVE);
        expect((await screen.findByRole("alert")).textContent).toContain("เกิดข้อผิดพลาดในการบันทึกวันนัดหมาย");
        expect(field().value).toBe("2026-06-10");
        expect(refresh).not.toHaveBeenCalled();
        save.mockResolvedValueOnce(stale(iso("2026-06-10")));
        click(SAVE);
        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
        expect(save).toHaveBeenLastCalledWith("a", "2026-06-10", null);
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("shows a rejection, keeps the draft and refreshes when the activity changed", async () => {
        render(editor("a", null));
        click(OPEN);
        pick("2026-06-10");
        save.mockResolvedValueOnce({ success: false, error: "กิจกรรมล็อก", refreshRequired: true });
        click(SAVE);
        expect((await screen.findByRole("alert")).textContent).toBe("กิจกรรมล็อก");
        expect(field().value).toBe("2026-06-10");
        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("submits once when double-clicked", async () => {
        const pending = Promise.withResolvers<Result>();
        save.mockReturnValueOnce(pending.promise);
        render(editor("a", null));
        click(OPEN);
        pick("2026-06-10");
        const submit = button(SAVE);
        act(() => { submit.click(); submit.click(); });
        expect(save).toHaveBeenCalledTimes(1);
        expect(button(CANCEL).disabled).toBe(true);
        await act(async () => pending.resolve({ success: true }));
        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("drops the draft and ignores the late response when another activity is shown", async () => {
        const pending = Promise.withResolvers<Result>();
        save.mockReturnValueOnce(pending.promise);
        const { rerender } = render(editor("a", null));
        click(OPEN);
        pick("2026-06-10");
        click(SAVE);
        rerender(editor("b", new Date(iso("2026-07-01"))));
        click(OPEN);
        expect(field().value).toBe("2026-07-01");
        await act(async () => pending.resolve(stale(iso("2026-06-20"))));
        expect(screen.queryByRole("alert")).toBeNull();
        expect(refresh).not.toHaveBeenCalled();

        save.mockResolvedValueOnce({ success: true });
        pick("2026-07-02");
        click(SAVE);
        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
        expect(save).toHaveBeenLastCalledWith("b", "2026-07-02", iso("2026-07-01"));
    });

    it("offers no editing once the activity is locked", () => {
        const { rerender } = render(editor("a", null));
        click(OPEN);
        rerender(editor("a", null, true));
        expect(screen.queryAllByRole("button")).toHaveLength(0);
        expect(screen.queryByLabelText("วันนัดหมาย", { selector: "input" })).toBeNull();
    });
});

describe("scheduled date values", () => {
    it("keep the exact time in the baseline and the Thai day in the input", () => {
        for (const value of ["2026-12-31T17:00:00.000Z", new Date("2026-12-31T17:00:00.000Z")]) {
            expect(toScheduledDateBaseline(value)).toBe("2026-12-31T17:00:00.000Z");
            expect(toScheduledDateInputValue(value)).toBe("2027-01-01");
        }
        expect(toScheduledDateBaseline(null)).toBeNull();
        expect(toScheduledDateInputValue(null)).toBe("");
    });
});
