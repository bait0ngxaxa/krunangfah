// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TeacherNotesSection } from "@/components/activity/ActivityWorkspace/components/TeacherNotesSection";
import { useTeacherNotesDraft } from "@/components/activity/ActivityWorkspace/useTeacherNotesDraft";
import { TeacherAssessmentForm } from "@/components/activity/TeacherAssessmentForm";
import { submitTeacherAssessment, updateTeacherNotes } from "@/lib/actions/activity";
import type { SavedAssessment } from "@/lib/actions/activity/types";

const { push, refresh, toastError, toastSuccess } = vi.hoisted(() => ({
    push: vi.fn(), refresh: vi.fn(), toastError: vi.fn(), toastSuccess: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError } }));
vi.mock("@/lib/actions/activity", () => ({
    submitTeacherAssessment: vi.fn(),
    updateTeacherNotes: vi.fn(),
}));

const save = vi.mocked(updateTeacherNotes);
const submit = vi.mocked(submitTeacherAssessment);
const keepLabel = "ใช้ข้อความของฉันต่อ";
const latestLabel = "ทิ้งข้อความของฉันและใช้ข้อมูลล่าสุด";
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

describe("teacher notes draft", () => {
    function Notes({ id = "a", saved }: { id?: string; saved: string | null }) {
        const draft = useTeacherNotesDraft({ id, teacherNotes: saved }, "workspace");
        return <TeacherNotesSection key={id} draft={draft} savedNotes={saved} riskLevel="yellow" />;
    }
    const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "บันทึกของครู" });
    const type = (value: string) => fireEvent.change(field(), { target: { value } });
    const stale = (teacherNotes: string | null) => ({
        success: false as const, code: "STALE_DATA" as const, error: "stale", latest: { teacherNotes },
    });
    const saved = { success: true } as Awaited<ReturnType<typeof updateTeacherNotes>>;

    it("keeps a dirty draft and its original baseline when newer notes arrive", async () => {
        const { rerender } = render(<Notes saved="เดิม" />);
        click("แก้ไขบันทึก");
        type("ร่างของฉัน");
        rerender(<Notes saved="ของครูอีกคน" />);
        expect(field().value).toBe("ร่างของฉัน");

        save.mockResolvedValueOnce(stale("ของครูอีกคน"));
        click("บันทึก");
        await screen.findByRole("alert");
        expect(save).toHaveBeenLastCalledWith("a", "ร่างของฉัน", "เดิม");
        expect(screen.getByRole("alert").textContent).toContain("ของครูอีกคน");
        expect(field().value).toBe("ร่างของฉัน");
        expect(toastSuccess).not.toHaveBeenCalled();
        expect(screen.getByRole<HTMLButtonElement>("button", { name: "บันทึก" }).disabled).toBe(true);

        click(keepLabel);
        save.mockResolvedValueOnce(saved);
        click("บันทึก");
        await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));
        expect(save).toHaveBeenLastCalledWith("a", "ร่างของฉัน", "ของครูอีกคน");
    });

    it("discards the draft only when the teacher chooses the latest notes", async () => {
        render(<Notes saved={null} />);
        type("ร่างของฉัน");
        save.mockResolvedValueOnce(stale("ล่าสุด"));
        click("บันทึก");
        await screen.findByRole("alert");
        expect(refresh).not.toHaveBeenCalled();
        click(latestLabel);
        expect(field().value).toBe("ล่าสุด");
        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("saves again before the refresh arrives, then closes the editor once it does", async () => {
        const { rerender } = render(<Notes saved={null} />);
        save.mockResolvedValue(saved);
        type("หนึ่ง");
        click("บันทึก");
        await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));
        type("สอง");
        click("บันทึก");
        await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(2));
        expect(save.mock.calls).toEqual([["a", "หนึ่ง", null], ["a", "สอง", "หนึ่ง"]]);
        rerender(<Notes saved="สอง" />);
        expect(screen.queryByRole("textbox")).toBeNull();
        expect(screen.getByText("สอง")).toBeDefined();
    });

    it("treats a retry after a lost response as saved", async () => {
        render(<Notes saved={null} />);
        type("ร่างของฉัน");
        save.mockRejectedValueOnce(new Error("Lost response")).mockResolvedValueOnce(stale("ร่างของฉัน"));
        click("บันทึก");
        await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
        expect(field().value).toBe("ร่างของฉัน");
        click("บันทึก");
        await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("never carries a draft or its baseline to another activity", async () => {
        const { rerender } = render(<Notes id="a" saved={null} />);
        type("ร่างของ a");
        rerender(<Notes id="b" saved={null} />);
        expect(field().value).toBe("");
        rerender(<Notes id="a" saved={null} />);
        expect(field().value).toBe("ร่างของ a");
        rerender(<Notes id="b" saved="บันทึก b" />);
        click("แก้ไขบันทึก");
        type("แก้ b");
        save.mockResolvedValueOnce(saved);
        click("บันทึก");
        await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith("b", "แก้ b", "บันทึก b"));
    });

    it("locks input while a save is pending", async () => {
        const pending = Promise.withResolvers<Awaited<ReturnType<typeof updateTeacherNotes>>>();
        save.mockReturnValueOnce(pending.promise);
        render(<Notes saved={null} />);
        type("ร่างของฉัน");
        click("บันทึก");
        expect(field().disabled).toBe(true);
        await act(async () => pending.resolve({ success: false, error: "ปฏิเสธ" }));
        expect(field().value).toBe("ร่างของฉัน");
        expect(toastError).toHaveBeenCalledWith("ปฏิเสธ");
    });
});

describe("teacher assessment form", () => {
    const opened: SavedAssessment = {
        internalProblems: "ภายในเดิม", externalProblems: "ภายนอกเดิม", problemType: "external",
        updatedAt: "2026-06-01T05:00:00.123Z",
    };
    const latest: SavedAssessment = {
        internalProblems: "ภายในล่าสุด", externalProblems: "ภายนอกล่าสุด", problemType: "internal",
        updatedAt: "2026-06-01T06:00:00.456Z",
    };
    const form = (savedAssessment = opened) => (
        <TeacherAssessmentForm studentId="student" studentName="นักเรียนทดสอบ" activityProgressId="progress"
            activityNumber={1} activityTitle="กิจกรรมทดสอบ" riskLevel="yellow" savedAssessment={savedAssessment} />
    );
    const internal = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "ปัญหาภายใน" });
    const saveButton = "บันทึกผลการประเมิน";
    const staleResult = (value: SavedAssessment) => ({
        success: false as const, code: "STALE_DATA" as const, error: "stale", latest: value,
    });

    it("loads the saved assessment and submits the version it was opened with", async () => {
        const { rerender } = render(form());
        expect(internal().value).toBe("ภายในเดิม");
        expect(screen.getByRole("button", { name: "ปัญหาภายนอก" }).getAttribute("aria-pressed")).toBe("true");
        fireEvent.change(internal(), { target: { value: "ร่างของฉัน" } });
        rerender(form(latest));
        expect(internal().value).toBe("ร่างของฉัน");

        submit.mockResolvedValueOnce(staleResult(latest));
        click(saveButton);
        await screen.findByRole("alert");
        expect(submit).toHaveBeenLastCalledWith("progress", {
            internalProblems: "ร่างของฉัน", externalProblems: "ภายนอกเดิม", problemType: "external",
        }, opened.updatedAt);
        expect(push).not.toHaveBeenCalled();
        expect(internal().value).toBe("ร่างของฉัน");
        expect(screen.getByRole("alert").textContent).toContain("ภายในล่าสุด");
        click(saveButton);
        expect(submit).toHaveBeenCalledTimes(1);

        click(keepLabel);
        submit.mockResolvedValueOnce({ success: true });
        click(saveButton);
        await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
        expect(submit.mock.calls[1][2]).toBe(latest.updatedAt);
    });

    it("replaces the draft only after the teacher chooses the latest assessment", async () => {
        render(form());
        submit.mockResolvedValueOnce(staleResult(latest));
        click(saveButton);
        await screen.findByRole("alert");
        click(latestLabel);
        expect(internal().value).toBe("ภายในล่าสุด");
        expect(screen.getByRole("button", { name: "ปัญหาภายใน" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("does not offer to load an assessment that does not exist", async () => {
        render(form());
        submit.mockResolvedValueOnce(staleResult({
            ...latest, internalProblems: null, externalProblems: null, problemType: null,
        }));
        click(saveButton);
        await screen.findByRole("alert");
        expect(screen.queryByRole("button", { name: latestLabel })).toBeNull();
        expect(internal().value).toBe("ภายในเดิม");
    });

    it("continues when a retry finds its own answers already saved", async () => {
        render(form());
        submit.mockResolvedValueOnce(staleResult({ ...opened, updatedAt: latest.updatedAt }));
        click(saveButton);
        await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
        expect(screen.queryByRole("alert")).toBeNull();
    });
});
