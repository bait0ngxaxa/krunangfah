// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { toast } from "sonner";
import { StudentProfileEditModal } from "@/components/student/profile/StudentProfileEditModal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { updateStudentProfile } from "@/lib/actions/student/mutations";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/actions/student/mutations", () => ({ updateStudentProfile: vi.fn() }));

it("keeps the profile save action busy through failure and allows a retry", async () => {
    const student = { id: "fixture", firstName: "ตัวอย่าง", lastName: "ทดสอบ", class: "ม.1/1", studentId: "fixture-code", gender: null, age: null, status: "ACTIVE" as const };
    const onSaved = vi.fn();
    const onClose = vi.fn();
    const request = Promise.withResolvers<Awaited<ReturnType<typeof updateStudentProfile>>>();
    const update = vi.mocked(updateStudentProfile);
    update.mockReturnValueOnce(request.promise);
    render(<StudentProfileEditModal student={student} activePhqResultId="fixture-phq" isOpen onSaved={onSaved} onClose={onClose} />);

    fireEvent.change(screen.getByRole("textbox", { name: "ชื่อ" }), { target: { value: "แก้ไข" } });
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "บันทึก" });
    fireEvent.click(save);
    expect(save.getAttribute("aria-busy")).toBe("true");
    expect(save.disabled).toBe(true);
    const cancel = screen.getByRole<HTMLButtonElement>("button", { name: "ยกเลิก" });
    expect(cancel.disabled).toBe(true);
    expect(cancel.getAttribute("aria-busy")).not.toBe("true");
    fireEvent.click(save);
    expect(update).toHaveBeenCalledOnce();

    await act(async () => request.reject(new Error("offline")));
    expect(toast.error).toHaveBeenCalled();
    expect(save.disabled).toBe(false);
    expect(cancel.disabled).toBe(false);

    update.mockResolvedValueOnce({ success: true, student: { ...student, firstName: "แก้ไข" }, message: "บันทึกแล้ว" });
    await act(async () => { fireEvent.click(save); });
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
});

it("keeps only confirmation busy and preserves the error announcement and dismissal gate", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const props = { isOpen: true, title: "ยืนยันการลบ", message: "รายการทดสอบ", onConfirm, onCancel };
    const { rerender } = render(<ConfirmDialog {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "ยืนยัน" }));
    rerender(<ConfirmDialog {...props} isLoading />);
    const confirm = screen.getByRole<HTMLButtonElement>("button", { name: "กำลังดำเนินการ…" });
    const cancel = screen.getByRole<HTMLButtonElement>("button", { name: "ยกเลิก" });
    expect(confirm.getAttribute("aria-busy")).toBe("true");
    expect(confirm.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(confirm.disabled).toBe(true);
    expect(cancel.disabled).toBe(true);
    expect(cancel.getAttribute("aria-busy")).not.toBe("true");
    fireEvent.click(confirm);
    fireEvent.click(cancel);
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();

    rerender(<ConfirmDialog {...props} error="ลองใหม่อีกครั้ง" />);
    expect(screen.getByRole("alert").textContent).toBe("ลองใหม่อีกครั้ง");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "ยืนยัน" }).disabled).toBe(false);
});
