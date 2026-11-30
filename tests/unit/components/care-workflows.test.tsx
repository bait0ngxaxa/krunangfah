// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AddCounselingModal } from "@/components/student/counseling/AddCounselingModal";
import { createCounselingSession } from "@/lib/actions/counseling.actions";
import { AddHomeVisitModal } from "@/components/student/home-visit/AddHomeVisitModal";
import { createHomeVisit } from "@/lib/actions/home-visit.actions";
import { uploadHomeVisitPhoto } from "@/lib/actions/home-visit-photo.actions";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CareDialog } from "@/components/ui/CareDialog";
import { TeacherReferralModal } from "@/components/student/referral/TeacherReferralModal";
import { createStudentReferral, getTeachersForReferral } from "@/lib/actions/referral.actions";
import { TeacherAssessmentForm } from "@/components/activity/TeacherAssessmentForm";
import { submitTeacherAssessment } from "@/lib/actions/activity";

const { push, toastError } = vi.hoisted(() => ({ push: vi.fn(), toastError: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: toastError } }));
vi.mock("@/lib/actions/referral.actions", () => ({
    createStudentReferral: vi.fn(),
    getTeachersForReferral: vi.fn(),
}));
vi.mock("@/lib/actions/activity", () => ({ submitTeacherAssessment: vi.fn() }));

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
    const create = vi.mocked(createCounselingSession);
    create.mockImplementationOnce(() => new Promise((_, reject) => {
        rejectSave = reject;
    }));
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    const { unmount } = render(<AddCounselingModal studentId="student" onClose={onClose} onSuccess={onSuccess} />);

    const dialog = screen.getByRole("dialog", { name: "เพิ่มบันทึกการให้คำปรึกษา" });
    const name = screen.getByRole("textbox", { name: /ครูที่พูดคุย/ });
    const summary = screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ });
    fireEvent.change(name, { target: { value: "ครูทดสอบ" } });
    fireEvent.change(summary, { target: { value: "บันทึกทดสอบ" } });
    const form = name.closest("form");
    if (!form) throw new Error("Counseling form missing");
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(createCounselingSession).toHaveBeenCalledTimes(1);
    const [submitted] = create.mock.calls[0];
    expect(submitted.idempotencyKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    fireEvent.click(screen.getByRole("button", { name: "ปิดหน้าต่าง" }));
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(0);
    expect(rejectSave).toBeDefined();
    rejectSave?.(new Error("test failure"));
    const failure = await screen.findByRole("alert");
    expect(failure.textContent).toContain("ยังยืนยันผลการบันทึกไม่ได้");
    expect(failure.textContent).toContain("กรุณาลองส่งคำขอเดิมอีกครั้ง");
    await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByRole("button", { name: "ลองส่งคำขอเดิม" }));
    });
    expect((name as HTMLInputElement).value).toBe("ครูทดสอบ");
    expect((summary as HTMLTextAreaElement).value).toBe("บันทึกทดสอบ");
    expect((name as HTMLInputElement).readOnly).toBe(true);
    expect((summary as HTMLTextAreaElement).readOnly).toBe(true);
    await userEvent.type(summary, "ข้อความใหม่");
    expect((summary as HTMLTextAreaElement).value).toBe("บันทึกทดสอบ");

    fireEvent.click(screen.getByRole("button", { name: "ปิดหน้าต่าง" }));
    expect(screen.getByRole("alertdialog", { name: "ละทิ้งคำขอนี้หรือไม่" })).toBeDefined();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "กลับไปที่ฟอร์ม" }));
    create.mockResolvedValueOnce({
        success: true,
        replayed: true,
        session: {
            ...submitted,
            academicYearId: null,
            id: "saved",
            sessionNumber: 1,
            createdById: "teacher",
            createdAt: new Date(),
            updatedAt: new Date(),
        },
    });
    fireEvent.click(screen.getByRole("button", { name: "ลองส่งคำขอเดิม" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(create).toHaveBeenNthCalledWith(2, submitted);
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount();
    render(<AddCounselingModal studentId="student" onClose={onClose} onSuccess={onSuccess} />);
    fireEvent.change(screen.getByRole("textbox", { name: /ครูที่พูดคุย/ }), { target: { value: submitted.counselorName } });
    fireEvent.change(screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ }), { target: { value: submitted.summary } });
    create.mockResolvedValueOnce({ success: false, message: "ทดสอบการบันทึกไม่สำเร็จ" });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกข้อมูล" }));
    await screen.findByText("ทดสอบการบันทึกไม่สำเร็จ");
    const [intentional] = create.mock.calls[2];
    expect(intentional).toEqual({ ...submitted, idempotencyKey: expect.any(String) });
    expect(intentional.idempotencyKey).not.toBe(submitted.idempotencyKey);
    expect((screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ }) as HTMLTextAreaElement).readOnly).toBe(false);
});

it("requires explicit abandonment to dismiss a counseling request with an unknown outcome", async () => {
    const create = vi.mocked(createCounselingSession);
    create.mockResolvedValueOnce({ success: false, outcome: "unknown", message: "ยังยืนยันผลไม่ได้" });
    const onClose = vi.fn();
    const { unmount } = render(<AddCounselingModal studentId="student" onClose={onClose} onSuccess={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox", { name: /ครูที่พูดคุย/ }), { target: { value: "ครูทดสอบ" } });
    fireEvent.change(screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ }), { target: { value: "บันทึกทดสอบ" } });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกข้อมูล" }));
    await screen.findByText("ยังยืนยันผลไม่ได้");
    fireEvent.click(screen.getByRole("button", { name: "ยกเลิก" }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "ละทิ้งคำขอ" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(1);
    unmount();

    render(<AddCounselingModal studentId="student" onClose={onClose} onSuccess={vi.fn()} />);
    expect((screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ }) as HTMLTextAreaElement).value).toBe("");
    expect(screen.getByRole("button", { name: "บันทึกข้อมูล" })).toBeDefined();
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
    const renderDialogs = (isOpen: boolean, isLoading: boolean) => (
        <CareDialog aria-label="เพิ่มรูปภาพ" onDismiss={closeForm}>
            <ConfirmDialog
                care isOpen={isOpen} isLoading={isLoading}
                title="ยืนยันการลบรูปภาพ" message="ต้องการลบรูปภาพนี้หรือไม่?"
                onConfirm={confirmDelete} onCancel={cancelDelete}
            />
        </CareDialog>
    );
    const { rerender } = render(renderDialogs(false, false));
    rerender(renderDialogs(true, true));
    const confirm = screen.getByRole("alertdialog", { name: "ยืนยันการลบรูปภาพ" });
    fireEvent(within(confirm).getByRole("button", { name: "ยกเลิก" }), new MouseEvent("click", { bubbles: true }));
    fireEvent(confirm, new Event("cancel", { cancelable: true, bubbles: true }));
    expect(cancelDelete).not.toHaveBeenCalled();
    expect(closeForm).not.toHaveBeenCalled();
    rerender(renderDialogs(true, false));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(cancelDelete).toHaveBeenCalledTimes(1);
    expect(closeForm).not.toHaveBeenCalled();
});

it("offers a retry after a failed teacher query and submits the selected recipient once", async () => {
    vi.mocked(getTeachersForReferral).mockRejectedValueOnce(new Error("network"));
    vi.mocked(getTeachersForReferral).mockResolvedValue({
        status: "success",
        data: [{ userId: "recipient", name: "ครูทดสอบ", advisoryClass: "ม.1/1" }],
    });
    vi.mocked(createStudentReferral).mockResolvedValue({ success: true, message: "ส่งต่อสำเร็จ" });
    const onSuccess = vi.fn();
    render(<TeacherReferralModal studentId="student" studentName="นักเรียนทดสอบ" onClose={vi.fn()} onSuccess={onSuccess} />);
    expect((await screen.findByRole("alert")).textContent).toContain("ไม่สามารถโหลดรายชื่อครูได้");
    expect(screen.queryByText("ไม่พบครูในโรงเรียน")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "โหลดข้อมูลอีกครั้ง" }));
    fireEvent.click(await screen.findByRole("radio", { name: /ครูทดสอบ/ }));
    const form = screen.getByRole("button", { name: "ส่งต่อ" }).closest("form");
    if (!form) throw new Error("Referral form missing");
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(createStudentReferral).toHaveBeenCalledExactlyOnceWith({ studentId: "student", toTeacherUserId: "recipient" });
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
});

it("preserves assessment inputs and stays on the form when the action rejects a save", async () => {
    vi.mocked(submitTeacherAssessment).mockResolvedValue({ success: false, error: "ไม่สามารถบันทึกข้อมูลได้" });
    render(
        <TeacherAssessmentForm studentId="student" studentName="นักเรียนทดสอบ"
            activityProgressId="progress" activityNumber={1} activityTitle="กิจกรรมทดสอบ" riskLevel="yellow" />,
    );
    const internal = screen.getByRole("textbox", { name: "ปัญหาภายใน" });
    fireEvent.change(internal, { target: { value: "ข้อมูลภายในทดสอบ" } });
    fireEvent.change(screen.getByRole("textbox", { name: "ปัญหาภายนอก" }), { target: { value: "ข้อมูลภายนอกทดสอบ" } });
    fireEvent.click(screen.getByRole("button", { name: "ปัญหาภายใน" }));
    const save = screen.getByRole("button", { name: "บันทึกผลการประเมิน" });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("ไม่สามารถบันทึกข้อมูลได้"));
    expect(submitTeacherAssessment).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    expect((internal as HTMLTextAreaElement).value).toBe("ข้อมูลภายในทดสอบ");
    expect(screen.getByRole("button", { name: "ปัญหาภายใน" }).getAttribute("aria-pressed")).toBe("true");
});

function prepareAssessment() {
    const view = render(
        <TeacherAssessmentForm studentId="student" studentName="นักเรียนทดสอบ"
            activityProgressId="progress" activityNumber={1} activityTitle="กิจกรรมทดสอบ"
            riskLevel="yellow" phqResultId="assessment" returnContext={{ year: "year:2569" }} />,
    );
    const internal = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "ปัญหาภายใน" });
    const external = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "ปัญหาภายนอก" });
    fireEvent.change(internal, { target: { value: "ข้อมูลภายในทดสอบ" } });
    fireEvent.change(external, { target: { value: "ข้อมูลภายนอกทดสอบ" } });
    const internalOption = screen.getByRole<HTMLButtonElement>("button", { name: "ปัญหาภายใน" });
    const externalOption = screen.getByRole<HTMLButtonElement>("button", { name: "ปัญหาภายนอก" });
    fireEvent.click(internalOption);
    fireEvent.click(screen.getByRole("button", { name: "บันทึกผลการประเมิน" }));
    return { ...view, internal, external, internalOption, externalOption };
}

it("locks the assessment draft during a deferred save, restores it after rejection and navigates using the submitted selection", async () => {
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof submitTeacherAssessment>>>();
    vi.mocked(submitTeacherAssessment).mockReturnValueOnce(pending.promise);
    const { internal, external, internalOption, externalOption } = prepareAssessment();
    const user = userEvent.setup();

    await user.type(internal, "แก้ระหว่างรอ");
    await user.type(external, "แก้ระหว่างรอ");
    await user.click(externalOption);
    await user.click(screen.getByRole("button", { name: "กำลังบันทึกข้อมูล…" }));
    expect(internal.value).toBe("ข้อมูลภายในทดสอบ");
    expect(external.value).toBe("ข้อมูลภายนอกทดสอบ");
    expect(internalOption.disabled && externalOption.disabled).toBe(true);
    expect(internalOption.getAttribute("aria-pressed")).toBe("true");
    expect(submitTeacherAssessment).toHaveBeenCalledExactlyOnceWith("progress", {
        internalProblems: internal.value,
        externalProblems: external.value,
        problemType: "internal",
    });

    await act(async () => pending.reject(new Error("network")));
    expect(toastError).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(internal.value).toBe("ข้อมูลภายในทดสอบ");
    expect(external.value).toBe("ข้อมูลภายนอกทดสอบ");
    await user.type(internal, " เพิ่มเติม");
    expect(internal.value).toBe("ข้อมูลภายในทดสอบ เพิ่มเติม");
    await user.click(externalOption);

    const retry = Promise.withResolvers<Awaited<ReturnType<typeof submitTeacherAssessment>>>();
    vi.mocked(submitTeacherAssessment).mockReturnValueOnce(retry.promise);
    await user.click(screen.getByRole("button", { name: "บันทึกผลการประเมิน" }));
    await user.click(internalOption);
    expect(externalOption.getAttribute("aria-pressed")).toBe("true");
    await act(async () => retry.resolve({ success: true }));
    expect(push).toHaveBeenCalledExactlyOnceWith(
        "/students/student/help/start/encouragement?year=year%3A2569&activity=1&phqResultId=assessment&type=external",
    );
});

it.each(["success", "rejection"] as const)("lets a teacher leave during a pending assessment (%s)", async (outcome) => {
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof submitTeacherAssessment>>>();
    vi.mocked(submitTeacherAssessment).mockReturnValueOnce(pending.promise);
    const { unmount } = prepareAssessment();
    expect(screen.getByRole("link", { name: "กลับหน้าข้อมูลนักเรียน" }).getAttribute("href"))
        .toBe("/students/student?year=year%3A2569");
    unmount();
    await act(async () => {
        if (outcome === "success") pending.resolve({ success: true });
        else pending.reject(new Error("network after leaving"));
    });
    expect(push).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
});
