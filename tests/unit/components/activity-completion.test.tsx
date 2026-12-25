// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityWorkspace } from "@/components/activity/ActivityWorkspace/ActivityWorkspace";
import type { ActivityProgressData } from "@/components/activity/ActivityWorkspace/types";
import type { CareReturnContext } from "@/lib/constants/student-routes";
import { confirmActivityComplete, deleteWorksheetUpload, updateTeacherNotes } from "@/lib/actions/activity";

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
const COMPLETING = "กำลังบันทึก…";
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

describe("a completion that outlives its workspace", () => {
    interface View { student?: string; phq?: string; year?: string; progress: ActivityProgressData[] }
    const view = ({ student = "student", phq = "phq", year, progress }: View) => (
        <ActivityWorkspace studentId={student} studentName="นักเรียนทดสอบ" riskLevel="orange"
            activityProgress={progress} phqResultId={phq} returnContext={{ year }} />
    );
    const done = (progress: ActivityProgressData) => ({ ...progress, status: "completed" });
    const other = (id: string, activityNumber = 2) => ({ ...activity(activityNumber), id });
    const start = { progress: [activity(2), { ...activity(3), status: "locked" }] };
    const success: Confirmed = { success: true, activityNumber: 2 };

    const changes: [string, View][] = [
        ["student", { student: "other", progress: [other("other-student")] }],
        ["screening", { phq: "newer", progress: [other("other-screening")] }],
        ["return context", { ...start, year: "2569" }],
        ["activity, after an admin reset", { progress: [activity(1), { ...activity(2), status: "locked" }] }],
    ];
    const outcomes: [string, (pending: PromiseWithResolvers<Confirmed>) => void][] = [
        ["succeeds", (pending) => pending.resolve(success)],
        ["is refused", (pending) => pending.resolve({ success: false, error: "ปฏิเสธ", refreshRequired: true })],
        ["is lost", (pending) => pending.reject(new Error("offline"))],
    ];
    const cases = changes.flatMap(([change, next]) =>
        outcomes.map(([outcome, settle]) => ({ change, next, outcome, settle })));

    function begin(): { pending: PromiseWithResolvers<Confirmed>; show: (next: View) => void } {
        const pending = Promise.withResolvers<Confirmed>();
        confirm.mockReturnValueOnce(pending.promise);
        const { rerender } = render(view(start));
        click(COMPLETE);
        expect(button(COMPLETING).disabled).toBe(true);
        return { pending, show: (next) => rerender(view(next)) };
    }
    function expectSilence(): void {
        for (const effect of [push, refresh, toastError, toastSuccess]) expect(effect).not.toHaveBeenCalled();
    }

    it.each(cases)("stays silent when the $change changes and it $outcome", async ({ next, settle }) => {
        const { pending, show } = begin();
        show(next);
        // The new workspace is usable at once, and its draft survives the old response.
        type("ร่างใหม่");
        await act(async () => settle(pending));
        expectSilence();
        expect(field().value).toBe("ร่างใหม่");
        expect(button(COMPLETE).disabled).toBe(false);
    });

    it("still navigates when its own success advanced the workspace first", async () => {
        const { pending, show } = begin();
        show({ progress: [done(activity(2)), activity(3)] });
        await act(async () => pending.resolve(success));
        expect(push).toHaveBeenCalledTimes(1);
        const url = new URL(push.mock.calls[0][0], "https://example.test");
        expect(url.pathname).toBe("/students/student/help/start/encouragement");
        expect(url.searchParams.get("activity")).toBe("2");
        expect(url.searchParams.get("phqResultId")).toBe("phq");
    });

    it("keeps the return context in the next page's address", async () => {
        render(view({ ...start, year: "2569" }));
        click(COMPLETE);
        await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
        expect(new URL(push.mock.calls[0][0], "https://example.test").searchParams.get("year")).toBe("2569");
    });

    it("cannot release or finish a newer completion", async () => {
        const { pending: older, show } = begin();
        show({ student: "other", progress: [other("newer")] });
        const newer = Promise.withResolvers<Confirmed>();
        confirm.mockReturnValueOnce(newer.promise);
        click(COMPLETE);
        expect(confirm).toHaveBeenLastCalledWith("newer");

        await act(async () => older.resolve(success));
        expectSilence();
        expect(button(COMPLETING).disabled).toBe(true);
        type("ห้ามพิมพ์ระหว่างยืนยัน");
        expect(field().value).toBe("");

        await act(async () => newer.resolve(success));
        expect(push).toHaveBeenCalledTimes(1);
        expect(push.mock.calls[0][0]).toContain("/students/other/");
    });

    it("cannot release a worksheet deletion started in the new workspace", async () => {
        const { pending, show } = begin();
        show({ student: "other", progress: [other("newer")] });
        const removal = Promise.withResolvers<{ success: boolean; message: string }>();
        vi.mocked(deleteWorksheetUpload).mockReturnValueOnce(removal.promise);
        fireEvent.click(screen.getAllByTitle("ลบไฟล์")[0]);
        fireEvent.click(screen.getAllByRole("button", { name: "ลบไฟล์" }).at(-1) as HTMLElement);
        expect(deleteWorksheetUpload).toHaveBeenCalledTimes(1);
        await act(async () => pending.resolve(success));
        click(COMPLETE);
        expect(confirm).toHaveBeenCalledTimes(1);
        await act(async () => removal.resolve({ success: true, message: "ลบแล้ว" }));
    });

    it.each(changes.slice(0, 2))("does not complete or announce notes saved before the %s changed", async (_name, next) => {
        const pending = Promise.withResolvers<Saved>();
        save.mockReturnValueOnce(pending.promise);
        const { rerender } = render(view(start));
        type();
        click(COMPLETE);
        click(SAVE_AND_COMPLETE);
        rerender(view(next));
        await act(async () => pending.resolve(savedResult));
        expect(confirm).not.toHaveBeenCalled();
        expectSilence();
        expect(field().value).toBe("");
        expect(button(COMPLETE).disabled).toBe(false);
    });

    it("tells the teacher when the activity moved on while notes were saving", async () => {
        const pending = Promise.withResolvers<Saved>();
        save.mockReturnValueOnce(pending.promise);
        const { rerender } = render(view(start));
        type();
        click(COMPLETE);
        click(SAVE_AND_COMPLETE);
        rerender(view({ progress: [done(activity(2)), activity(3)] }));
        await act(async () => pending.resolve(savedResult));
        expect(confirm).not.toHaveBeenCalled();
        expect(toastError).toHaveBeenCalledExactlyOnceWith("กิจกรรมนี้เปลี่ยนไปแล้ว กรุณาตรวจสอบก่อนยืนยันอีกครั้ง");
        expect(button(COMPLETE).disabled).toBe(false);
    });

    it("refreshes after notes are refused because the activity was relocked", async () => {
        render(view(start));
        type();
        save.mockResolvedValueOnce({ success: false, error: "กิจกรรมล็อก", refreshRequired: true });
        click("บันทึก");
        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
        expect(toastError).toHaveBeenCalledExactlyOnceWith("กิจกรรมล็อก");
        expect(field().value).toBe(DRAFT);
    });
});

describe("a notes save that outlives its workspace", () => {
    interface View { student?: string; phq?: string; context?: CareReturnContext; notes?: string | null; id?: string }
    const view = ({ student = "student", phq = "phq", context, notes = null, id = "progress-2" }: View = {}) => (
        <ActivityWorkspace studentId={student} studentName="นักเรียนทดสอบ" riskLevel="orange"
            activityProgress={[{ ...activity(2, notes), id }]} phqResultId={phq} returnContext={context} />
    );
    const HOME: View = { context: { year: "2569", tab: "activities" } };
    // Each keeps the same activity on screen, so only the workspace tells them apart.
    const moves: [string, View][] = [
        ["return context", { context: { year: "2568", tab: "activities" } }],
        ["student", { ...HOME, student: "other" }],
        ["screening", { ...HOME, phq: "newer" }],
    ];
    const outcomes: [string, (pending: PromiseWithResolvers<Saved>) => void][] = [
        ["succeeds", (pending) => pending.resolve(savedResult)],
        ["is refused", (pending) => pending.resolve({ success: false, error: "ปฏิเสธ" })],
        ["is refused with a refresh", (pending) =>
            pending.resolve({ success: false, error: "กิจกรรมล็อก", refreshRequired: true })],
        ["conflicts", (pending) => pending.resolve(stale("ของครูอีกคน"))],
        ["is lost", (pending) => pending.reject(new Error("offline"))],
    ];
    const cases = moves.flatMap(([move, next]) =>
        outcomes.map(([outcome, settle]) => ({ move, next, outcome, settle })));

    function begin(complete = true) {
        const pending = Promise.withResolvers<Saved>();
        save.mockReturnValueOnce(pending.promise);
        const { rerender, unmount } = render(view(HOME));
        type();
        if (complete) {
            click(COMPLETE);
            click(SAVE_AND_COMPLETE);
        } else {
            click("บันทึก");
        }
        expect(save).toHaveBeenCalledExactlyOnceWith("progress-2", DRAFT, null);
        expect(field().disabled).toBe(true);
        return { pending, show: (next: View) => rerender(view(next)), unmount };
    }
    function expectNoSideEffects(): void {
        for (const effect of [push, refresh, toastError, toastSuccess, confirm]) {
            expect(effect).not.toHaveBeenCalled();
        }
        expect(screen.queryByRole("alert")).toBeNull();
    }

    it.each(cases)("changes nothing when the $move changes and the save $outcome", async ({ next, settle }) => {
        const { pending, show } = begin();
        show(next);
        // The new workspace is usable at once and keeps the unsaved text.
        expectStillEditing();
        type("ร่างใหม่กว่า");
        await act(async () => settle(pending));
        expectNoSideEffects();
        expectStillEditing("ร่างใหม่กว่า");
    });

    it.each(outcomes)("stays obsolete after leaving and returning when the save %s", async (_name, settle) => {
        const { pending, show } = begin();
        show(moves[0][1]);
        show(HOME);
        type("ร่างหลังกลับมา");
        await act(async () => settle(pending));
        expectNoSideEffects();
        expectStillEditing("ร่างหลังกลับมา");
    });

    it.each(outcomes)("applies to an ordinary save that %s", async (_name, settle) => {
        const { pending, show } = begin(false);
        show(moves[0][1]);
        await act(async () => settle(pending));
        expectNoSideEffects();
        expectStillEditing();
    });

    it.each(outcomes)("says nothing after the page is left and the save %s", async (_name, settle) => {
        const { pending, unmount } = begin();
        unmount();
        await act(async () => settle(pending));
        expectNoSideEffects();
    });

    it("cannot unlock, announce or finish a newer save", async () => {
        const { pending: older, show } = begin();
        show(moves[0][1]);
        const newer = Promise.withResolvers<Saved>();
        save.mockReturnValueOnce(newer.promise);
        type("ฉบับใหม่");
        click(COMPLETE);
        click(SAVE_AND_COMPLETE);
        expect(save).toHaveBeenLastCalledWith("progress-2", "ฉบับใหม่", null);

        await act(async () => older.resolve(savedResult));
        expectNoSideEffects();
        expect(field().disabled).toBe(true);
        expect(button(COMPLETING).disabled).toBe(true);

        await act(async () => newer.resolve(savedResult));
        expect(toastSuccess).toHaveBeenCalledTimes(1);
        expect(confirm).toHaveBeenCalledExactlyOnceWith("progress-2");
        expect(push).toHaveBeenCalledTimes(1);
        expect(push.mock.calls[0][0]).toContain("year=2568");
    });

    it("cannot clear a newer conflict", async () => {
        const { pending, show } = begin();
        show(moves[0][1]);
        save.mockResolvedValueOnce(stale("ฉบับล่าสุด"));
        click("บันทึก");
        await screen.findByRole("alert");
        await act(async () => pending.resolve(savedResult));
        expect(screen.getByRole("alert").textContent).toContain("ฉบับล่าสุด");
        expect(field().value).toBe(DRAFT);
        expect(toastSuccess).not.toHaveBeenCalled();
    });

    it("treats text that the late save did store as saved once the page shows it", async () => {
        const { pending, show } = begin();
        show(moves[0][1]);
        await act(async () => pending.resolve(savedResult));
        show({ ...moves[0][1], notes: DRAFT });
        click(COMPLETE);
        expect(dialog()).toBeNull();
        await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
        expect(save).toHaveBeenCalledTimes(1);
    });

    it("finishes normally when equivalent props arrive in another object and order", async () => {
        const { pending, show } = begin();
        show({ context: { tab: "activities", round: undefined, year: "2569" } });
        expect(field().disabled).toBe(true);
        await act(async () => pending.resolve(savedResult));
        expect(toastSuccess).toHaveBeenCalledTimes(1);
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(push).toHaveBeenCalledTimes(1);
    });
});
