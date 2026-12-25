// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityWorkspace } from "@/components/activity/ActivityWorkspace/ActivityWorkspace";
import type { ActivityProgressData } from "@/components/activity/ActivityWorkspace/types";
import { confirmActivityComplete, updateTeacherNotes } from "@/lib/actions/activity";

const { push, refresh, toastError, toastSuccess } = vi.hoisted(() => ({
    push: vi.fn(), refresh: vi.fn(), toastError: vi.fn(), toastSuccess: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError, info: vi.fn() } }));
vi.mock("@/lib/actions/activity", () => ({
    confirmActivityComplete: vi.fn(),
    deleteWorksheetUpload: vi.fn(),
    updateTeacherNotes: vi.fn(),
    uploadWorksheet: vi.fn(),
}));
vi.mock("@/lib/actions/activity/mutations", () => ({ updateScheduledDate: vi.fn() }));

type Saved = Awaited<ReturnType<typeof updateTeacherNotes>>;
type Confirmed = Awaited<ReturnType<typeof confirmActivityComplete>>;

const save = vi.mocked(updateTeacherNotes);
const confirm = vi.mocked(confirmActivityComplete);
const DRAFT = "ร่างของฉัน\nบรรทัดที่สอง ";
const savedResult = { success: true } as Saved;
const stale = (teacherNotes: string | null): Saved => ({
    success: false, code: "STALE_DATA", error: "stale", latest: { teacherNotes },
});

const activity = (
    activityNumber: number,
    teacherNotes: string | null = null,
    uploads = 2,
): ActivityProgressData => ({
    id: `progress-${activityNumber}`,
    activityNumber,
    status: "in_progress",
    teacherNotes,
    scheduledDate: null,
    worksheetUploads: Array.from({ length: uploads }, (_, index) => ({
        id: `upload-${index}`, worksheetNumber: index + 1,
        fileName: `ใบงาน ${index}.png`, fileUrl: `/api/uploads/worksheets/${index}.png`,
    })),
});
const workspace = (progress: ActivityProgressData) => (
    <ActivityWorkspace studentId="student" studentName="นักเรียนทดสอบ" riskLevel="orange"
        activityProgress={[progress]} phqResultId="phq" />
);

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "บันทึกของครู" });
const type = (value = DRAFT) => fireEvent.change(field(), { target: { value } });
const dialog = () => screen.queryByRole("alertdialog");
const COMPLETE = "ยืนยันจบกิจกรรม";
const SAVE_AND_COMPLETE = "บันทึกและจบกิจกรรม";
const DISCARD = "ทิ้งข้อความและจบกิจกรรม";

/** The teacher is still here, with the draft intact and every control usable. */
function expectStillEditing(value = DRAFT): void {
    expect(push).not.toHaveBeenCalled();
    expect(field().value).toBe(value);
    expect(field().disabled).toBe(false);
    expect(button(COMPLETE).disabled).toBe(false);
}

beforeEach(() => {
    // jsdom does not implement the native top layer.
    Object.defineProperties(HTMLDialogElement.prototype, {
        showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
        close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
    });
    confirm.mockResolvedValue({ success: true, activityNumber: 2 });
});
afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

describe("completion without unsaved notes", () => {
    it.each([
        [1, null, "/students/student/help/start/assessment"],
        [2, "บันทึกเดิม", "/students/student/help/start/encouragement"],
    ])("completes activity %i directly and opens the next step", async (number, notes, path) => {
        confirm.mockResolvedValueOnce({ success: true, activityNumber: number });
        render(workspace(activity(number, notes)));
        click(COMPLETE);
        expect(dialog()).toBeNull();
        await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
        const url = new URL(push.mock.calls[0][0], "https://example.test");
        expect(url.pathname).toBe(path);
        expect(url.search).toContain("phq");
        expect(confirm).toHaveBeenCalledExactlyOnceWith(`progress-${number}`);
        expect(save).not.toHaveBeenCalled();
    });

    it("completes directly after an ordinary save", async () => {
        render(workspace(activity(2)));
        type();
        save.mockResolvedValueOnce(savedResult);
        click("บันทึก");
        await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));
        click(COMPLETE);
        expect(dialog()).toBeNull();
        await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
        expect(save).toHaveBeenCalledTimes(1);
    });

    it("still requires every worksheet", () => {
        render(workspace(activity(2, null, 1)));
        expect(screen.queryByRole("button", { name: COMPLETE })).toBeNull();
    });
});

describe("completion with a dirty draft", () => {
    beforeEach(() => {
        render(workspace(activity(2)));
        type();
        click(COMPLETE);
    });

    it("asks first and keeps every character when the teacher returns", () => {
        for (const leave of [
            () => click("กลับไปแก้ไข"),
            () => fireEvent.keyDown(document, { key: "Escape" }),
            () => fireEvent(dialog() as HTMLElement, new Event("cancel", { cancelable: true })),
        ]) {
            expect(dialog()).not.toBeNull();
            leave();
            expect(dialog()).toBeNull();
            expectStillEditing();
            click(COMPLETE);
        }
        expect(confirm).not.toHaveBeenCalled();
        expect(save).not.toHaveBeenCalled();
    });

    it("completes without saving when the teacher discards", async () => {
        click(DISCARD);
        await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(save).not.toHaveBeenCalled();
    });

    it("keeps the draft when completion fails after discarding", async () => {
        confirm.mockResolvedValueOnce({ success: false, error: "ปฏิเสธ" });
        click(DISCARD);
        await waitFor(() => expect(toastError).toHaveBeenCalledWith("ปฏิเสธ"));
        expectStillEditing();
    });

    it("completes only after a definite save, once, even when double-clicked", async () => {
        const pendingSave = Promise.withResolvers<Saved>();
        const pendingConfirm = Promise.withResolvers<Confirmed>();
        save.mockReturnValueOnce(pendingSave.promise);
        confirm.mockReturnValueOnce(pendingConfirm.promise);
        const saveAndComplete = button(SAVE_AND_COMPLETE);
        act(() => { saveAndComplete.click(); saveAndComplete.click(); });
        expect(save).toHaveBeenCalledExactlyOnceWith("progress-2", DRAFT, null);
        expect(confirm).not.toHaveBeenCalled();
        expect(field().disabled).toBe(true);

        await act(async () => pendingSave.resolve(savedResult));
        expect(confirm).toHaveBeenCalledExactlyOnceWith("progress-2");
        expect(push).not.toHaveBeenCalled();
        // The text just saved cannot change, or be saved again, before leaving.
        type("พิมพ์ระหว่างรอ");
        expect(field().value).toBe(DRAFT);
        expect(button("บันทึก").disabled).toBe(true);

        await act(async () => pendingConfirm.resolve({ success: true, activityNumber: 2 }));
        expect(push).toHaveBeenCalledTimes(1);
        expect(save).toHaveBeenCalledTimes(1);
        expect(toastSuccess).toHaveBeenCalledTimes(1);
        expect(toastError).not.toHaveBeenCalled();
    });

    it.each([
        ["a rejection", () => save.mockResolvedValueOnce({ success: false, error: "ไม่มีสิทธิ์" }), "ไม่มีสิทธิ์"],
        ["a lost response", () => save.mockRejectedValueOnce(new Error("offline")), "เกิดข้อผิดพลาดในการบันทึก"],
    ])("stays on the page after %s", async (_name, arrange, message) => {
        arrange();
        click(SAVE_AND_COMPLETE);
        await waitFor(() => expect(toastError).toHaveBeenCalledExactlyOnceWith(message));
        expect(confirm).not.toHaveBeenCalled();
        expectStillEditing();

        // The original baseline is reused, and a match proves the draft was saved.
        save.mockResolvedValueOnce(stale(DRAFT));
        click(COMPLETE);
        click(SAVE_AND_COMPLETE);
        await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
        expect(save.mock.calls[1]).toEqual(["progress-2", DRAFT, null]);
        expect(confirm).toHaveBeenCalledTimes(1);
    });

    it("keeps saved notes as saved when completion then fails", async () => {
        save.mockResolvedValueOnce(savedResult);
        confirm.mockResolvedValueOnce({ success: false, error: "ยืนยันไม่สำเร็จ" });
        click(SAVE_AND_COMPLETE);
        await waitFor(() => expect(toastError).toHaveBeenCalledExactlyOnceWith("ยืนยันไม่สำเร็จ"));
        expectStillEditing();

        click(COMPLETE);
        expect(dialog()).toBeNull();
        await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
        expect(save).toHaveBeenCalledTimes(1);
        expect(toastSuccess).toHaveBeenCalledTimes(1);
    });

    it.each([
        ["keeps the teacher's draft", "ใช้ข้อความของฉันต่อ"],
        ["takes the latest notes", "ทิ้งข้อความของฉันและใช้ข้อมูลล่าสุด"],
    ])("blocks completion on a conflict until the teacher %s", async (_name, choice) => {
        save.mockResolvedValueOnce(stale("ของครูอีกคน"));
        click(SAVE_AND_COMPLETE);
        const notice = await screen.findByRole("alert");
        await waitFor(() => expect(document.activeElement).toBe(notice));
        button(COMPLETE).focus();
        click(COMPLETE);
        expect(document.activeElement).toBe(notice);
        expect(dialog()).toBeNull();
        expect(confirm).not.toHaveBeenCalled();
        expectStillEditing();

        click(choice);
        click(COMPLETE);
        if (choice === "ใช้ข้อความของฉันต่อ") {
            save.mockResolvedValueOnce(savedResult);
            click(SAVE_AND_COMPLETE);
        }
        await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
        expect(save.mock.calls.slice(1)).toEqual(
            choice === "ใช้ข้อความของฉันต่อ" ? [["progress-2", DRAFT, "ของครูอีกคน"]] : [],
        );
    });
});

describe("overlapping operations", () => {
    it("completes once when the button is double-clicked", async () => {
        const pending = Promise.withResolvers<Confirmed>();
        confirm.mockReturnValueOnce(pending.promise);
        render(workspace(activity(2)));
        const complete = button(COMPLETE);
        act(() => { complete.click(); complete.click(); });
        expect(confirm).toHaveBeenCalledTimes(1);
        type();
        expect(field().value).toBe("");
        await act(async () => pending.resolve({ success: true, activityNumber: 2 }));
        expect(push).toHaveBeenCalledTimes(1);
    });

    it("waits for an ordinary save, even within the same render", async () => {
        const pending = Promise.withResolvers<Saved>();
        save.mockReturnValueOnce(pending.promise);
        render(workspace(activity(2)));
        type();
        const [saveButton, complete] = [button("บันทึก"), button(COMPLETE)];
        act(() => { saveButton.click(); complete.click(); });
        expect(dialog()).toBeNull();
        expect(complete.disabled).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
        await act(async () => pending.resolve({ success: false, error: "ปฏิเสธ" }));
        expectStillEditing();
    });

    it("refuses a notes save in the same render as completion", async () => {
        render(workspace(activity(2)));
        type();
        click(COMPLETE);
        const [discard, saveButton] = [button(DISCARD), screen.getByText("บันทึก")];
        act(() => { discard.click(); saveButton.click(); });
        await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
        expect(save).not.toHaveBeenCalled();
    });

    it("does not complete or navigate after the page is left", async () => {
        const pendingSave = Promise.withResolvers<Saved>();
        save.mockReturnValueOnce(pendingSave.promise);
        const first = render(workspace(activity(2)));
        type();
        click(COMPLETE);
        click(SAVE_AND_COMPLETE);
        first.unmount();
        await act(async () => pendingSave.resolve(savedResult));
        expect(confirm).not.toHaveBeenCalled();

        const pendingConfirm = Promise.withResolvers<Confirmed>();
        confirm.mockReturnValueOnce(pendingConfirm.promise);
        const second = render(workspace(activity(2)));
        click(COMPLETE);
        second.unmount();
        await act(async () => pendingConfirm.resolve({ success: true, activityNumber: 2 }));
        expect(push).not.toHaveBeenCalled();
        expect(toastError).not.toHaveBeenCalled();
    });

    it("never completes a different activity that replaced this one mid-save", async () => {
        const pending = Promise.withResolvers<Saved>();
        save.mockReturnValueOnce(pending.promise);
        const { rerender } = render(workspace(activity(2)));
        type();
        click(COMPLETE);
        click(SAVE_AND_COMPLETE);
        rerender(workspace(activity(3)));
        await act(async () => pending.resolve(savedResult));
        expect(confirm).not.toHaveBeenCalled();
        expectStillEditing("");
    });

    it("saves against the original notes when newer ones arrive under a dirty draft", async () => {
        const { rerender } = render(workspace(activity(2)));
        type();
        click(COMPLETE);
        rerender(workspace(activity(2, "ของครูอีกคน")));
        save.mockResolvedValueOnce(stale("ของครูอีกคน"));
        click(SAVE_AND_COMPLETE);
        await screen.findByRole("alert");
        expect(save).toHaveBeenCalledExactlyOnceWith("progress-2", DRAFT, null);
        expect(confirm).not.toHaveBeenCalled();
        expectStillEditing();
    });

    it("offers no save for a blank draft", () => {
        render(workspace(activity(2, "บันทึกเดิม")));
        click("แก้ไขบันทึก");
        type("  ");
        click(COMPLETE);
        expect(dialog()).not.toBeNull();
        expect(screen.queryByRole("button", { name: SAVE_AND_COMPLETE })).toBeNull();
    });
});
