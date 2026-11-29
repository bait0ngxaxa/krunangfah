// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AddCounselingModal } from "@/components/student/counseling/AddCounselingModal";
import { createCounselingSession } from "@/lib/actions/counseling.actions";
import { AddHomeVisitModal } from "@/components/student/home-visit/AddHomeVisitModal";
import { createHomeVisit } from "@/lib/actions/home-visit.actions";
import { uploadHomeVisitPhoto } from "@/lib/actions/home-visit-photo.actions";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CareDialog } from "@/components/ui/CareDialog";

vi.mock("@/lib/actions/counseling.actions", () => ({
    createCounselingSession: vi.fn(),
}));
vi.mock("@/lib/actions/home-visit.actions", () => ({
    createHomeVisit: vi.fn(),
}));
vi.mock("@/lib/actions/home-visit-photo.actions", () => ({
    uploadHomeVisitPhoto: vi.fn(),
    deleteHomeVisitPhoto: vi.fn(),
}));
vi.mock("@/lib/utils/image-compression", () => ({
    compressImage: async (file: File) => file,
}));
vi.mock("@/lib/utils/upload-retry", () => ({
    retryUpload: async (operation: () => Promise<unknown>) => operation(),
}));

beforeEach(() => {
    // jsdom does not implement the native top layer.
    Object.defineProperties(HTMLDialogElement.prototype, {
        showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
        close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
    });
});
afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

it("keeps the counseling dialog open while saving and preserves the draft after failure", async () => {
    let rejectSave: ((reason: Error) => void) | undefined;
    vi.mocked(createCounselingSession).mockImplementation(() => new Promise((_, reject) => {
        rejectSave = reject;
    }));
    const onClose = vi.fn();
    render(<AddCounselingModal studentId="student" onClose={onClose} onSuccess={vi.fn()} />);

    const dialog = screen.getByRole("dialog", { name: "เพิ่มบันทึกการให้คำปรึกษา" });
    const name = screen.getByRole("textbox", { name: /ครูที่พูดคุย/ });
    fireEvent.change(name, { target: { value: "ครูทดสอบ" } });
    const form = name.closest("form");
    if (!form) throw new Error("Counseling form missing");
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(createCounselingSession).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "ปิดหน้าต่าง" }));
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(0);
    expect(rejectSave).toBeDefined();
    rejectSave?.(new Error("test failure"));
    expect((await screen.findByRole("alert")).textContent).toContain("เกิดข้อผิดพลาดในการบันทึกข้อมูล");
    expect((name as HTMLInputElement).value).toBe("ครูทดสอบ");
    fireEvent.click(screen.getByRole("button", { name: "ปิดหน้าต่าง" }));
    expect(onClose).toHaveBeenCalledTimes(1);
});

it("retains the home visit across a failed photo upload and retries with the same request ID", async () => {
    vi.mocked(createHomeVisit).mockResolvedValue({ success: true, visitId: "saved-visit" });
    vi.mocked(uploadHomeVisitPhoto).mockResolvedValue({
        success: false,
        message: "ลองอีกครั้ง",
        retryable: true,
    });
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    const { container } = render(
        <AddHomeVisitModal studentId="student" onClose={onClose} onSuccess={onSuccess} />,
    );
    const description = screen.getByRole("textbox", { name: /รายละเอียดการเยี่ยมบ้าน/ });
    fireEvent.change(description, { target: { value: "บันทึกทดสอบ" } });
    const form = description.closest("form");
    if (!form) throw new Error("Home visit form missing");
    fireEvent.submit(form);
    fireEvent.submit(form);

    await screen.findByRole("dialog", { name: "เพิ่มรูปภาพ" });
    expect(createHomeVisit).toHaveBeenCalledTimes(1);
    const picker = container.querySelector("input[type=file]");
    if (!picker) throw new Error("Photo picker missing");
    fireEvent.change(picker, { target: { files: [new File(["test"], "synthetic.png", { type: "image/png" })] } });
    const retry = await screen.findByRole("button", { name: "ลองอัปโหลดรูปเดิมอีกครั้ง" });
    fireEvent.click(retry);
    fireEvent.click(retry);
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(uploadHomeVisitPhoto).toHaveBeenCalledTimes(2);
    const calls = vi.mocked(uploadHomeVisitPhoto).mock.calls;
    expect(calls.map(([visitId]) => visitId)).toEqual(["saved-visit", "saved-visit"]);
    expect(calls[0][1].get("uploadRequestId")).toBeTruthy();
    expect(calls[0][1].get("uploadRequestId")).toBe(calls[1][1].get("uploadRequestId"));
    expect(createHomeVisit).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "เสร็จสิ้น" }));
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
});

it("routes nested Escape to the confirmation and blocks cancellation while deletion is pending", () => {
    const closeForm = vi.fn();
    const cancelDelete = vi.fn();
    const confirmDelete = vi.fn();
    const renderDialogs = (isLoading: boolean) => (
        <CareDialog aria-label="เพิ่มรูปภาพ" onDismiss={closeForm}>
            <ConfirmDialog
                care isOpen={true} isLoading={isLoading}
                title="ยืนยันการลบรูปภาพ" message="ต้องการลบรูปภาพนี้หรือไม่?"
                onConfirm={confirmDelete} onCancel={cancelDelete}
            />
        </CareDialog>
    );
    const { rerender } = render(renderDialogs(true));
    const confirm = screen.getByRole("alertdialog", { name: "ยืนยันการลบรูปภาพ" });
    fireEvent(within(confirm).getByRole("button", { name: "ยกเลิก" }), new MouseEvent("click", { bubbles: true }));
    fireEvent(confirm, new Event("cancel", { cancelable: true, bubbles: true }));
    expect(cancelDelete).not.toHaveBeenCalled();
    expect(closeForm).not.toHaveBeenCalled();
    rerender(renderDialogs(false));
    fireEvent(confirm, new Event("cancel", { cancelable: true, bubbles: true }));
    expect(cancelDelete).toHaveBeenCalledTimes(1);
    expect(closeForm).not.toHaveBeenCalled();
});
