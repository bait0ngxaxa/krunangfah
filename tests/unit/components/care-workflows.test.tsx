// @vitest-environment jsdom

import { UploadSection } from "@/components/activity/ActivityWorkspace/components/UploadSection";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AddCounselingModal } from "@/components/student/counseling/AddCounselingModal";
import { createCounselingSession } from "@/lib/actions/counseling.actions";
import { AddHomeVisitModal } from "@/components/student/home-visit/AddHomeVisitModal";
import { HomeVisitTab } from "@/components/student/home-visit/HomeVisitTab";
import { createHomeVisit, getHomeVisits } from "@/lib/actions/home-visit.actions";
import { uploadHomeVisitPhoto } from "@/lib/actions/home-visit-photo.actions";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CareDialog } from "@/components/ui/CareDialog";
import { TeacherReferralModal } from "@/components/student/referral/TeacherReferralModal";
import { createStudentReferral, getTeachersForReferral } from "@/lib/actions/referral.actions";
import { TeacherAssessmentForm } from "@/components/activity/TeacherAssessmentForm";
import { submitTeacherAssessment } from "@/lib/actions/activity";

const { push, refresh, toastError } = vi.hoisted(() => ({
    push: vi.fn(), refresh: vi.fn(), toastError: vi.fn(),
}));
vi.mock("next/navigation", () => ({
    useRouter: () => ({ push, refresh }),
    usePathname: () => window.location.pathname,
    useSearchParams: () => new URLSearchParams(window.location.search),
}));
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
    getHomeVisits: vi.fn(),
}));
vi.mock("@/components/student/home-visit/HomeVisitCard", () => ({
    HomeVisitCard: ({ visit }: { visit: { description: string } }) => <p>{visit.description}</p>,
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

const NEW_ASSESSMENT = {
    internalProblems: null, externalProblems: null, problemType: null,
    updatedAt: "2026-06-01T05:00:00.123Z",
};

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
    window.history.replaceState(null, "", "/");
});

it("keeps the counseling dialog open while saving and preserves the draft after failure", async () => {
    let rejectSave: ((reason: Error) => void) | undefined;
    const create = vi.mocked(createCounselingSession);
    create.mockImplementationOnce(() => new Promise((_, reject) => {
        rejectSave = reject;
    }));
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    const { unmount } = render(<AddCounselingModal studentId="student" onClose={onClose} onSuccess={onSuccess} onAbandon={vi.fn()} />);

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
    render(<AddCounselingModal studentId="student" onClose={onClose} onSuccess={onSuccess} onAbandon={vi.fn()} />);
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
    const onSuccess = vi.fn();
    const onAbandon = vi.fn();
    const modal = <AddCounselingModal studentId="student" onClose={onClose} onSuccess={onSuccess} onAbandon={onAbandon} />;
    const { unmount } = render(modal);
    fireEvent.change(screen.getByRole("textbox", { name: /ครูที่พูดคุย/ }), { target: { value: "ครูทดสอบ" } });
    fireEvent.change(screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ }), { target: { value: "บันทึกทดสอบ" } });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกข้อมูล" }));
    await screen.findByText("ยังยืนยันผลไม่ได้");
    const [original] = create.mock.calls[0];
    fireEvent.click(screen.getByRole("button", { name: "ยกเลิก" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(onAbandon).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "ละทิ้งคำขอ" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAbandon).toHaveBeenCalledTimes(1);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
    unmount();

    render(modal);
    expect((screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ }) as HTMLTextAreaElement).value).toBe("");
    fireEvent.change(screen.getByRole("textbox", { name: /ครูที่พูดคุย/ }), { target: { value: original.counselorName } });
    fireEvent.change(screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ }), { target: { value: original.summary } });
    create.mockResolvedValueOnce({ success: false, message: "ยืนยันผลของคำขอใหม่" });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกข้อมูล" }));
    await screen.findByText("ยืนยันผลของคำขอใหม่");
    expect(create).toHaveBeenCalledTimes(2);
    const [newRequest] = create.mock.calls[1];
    expect(newRequest).toEqual({ ...original, idempotencyKey: expect.any(String) });
    expect(newRequest.idempotencyKey).not.toBe(original.idempotencyKey);
});

it.each(["unavailable", "conflict"] as const)("blocks a fresh submission after a replay returns %s", async (outcome) => {
    const create = vi.mocked(createCounselingSession);
    create.mockRejectedValueOnce(new Error("Lost response"))
        .mockResolvedValueOnce({ success: false, outcome, message: "ใช้คำขอเดิมไม่ได้" })
        .mockResolvedValue({ success: false, message: "เกิดการส่งซ้ำที่ไม่คาดไว้" });
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    render(<AddCounselingModal studentId="student" onClose={onClose} onSuccess={onSuccess} onAbandon={vi.fn()} />);
    const name = screen.getByRole("textbox", { name: /ครูที่พูดคุย/ });
    const summary = screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ });
    fireEvent.change(name, { target: { value: "ครูทดสอบ" } });
    fireEvent.change(summary, { target: { value: "บันทึกทดสอบ" } });
    const form = name.closest("form");
    if (!form) throw new Error("Counseling form missing");
    fireEvent.submit(form);
    fireEvent.click(await screen.findByRole("button", { name: "ลองส่งคำขอเดิม" }));
    await screen.findByText("ใช้คำขอเดิมไม่ได้");
    expect((screen.getByRole("button", { name: "ลองส่งคำขอเดิม" }) as HTMLButtonElement).disabled).toBe(true);
    expect((summary as HTMLTextAreaElement).readOnly).toBe(true);
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
});

it("preserves the same counseling snapshot through repeated unknown outcomes, permission denial and restored access", async () => {
    const create = vi.mocked(createCounselingSession);
    create.mockRejectedValueOnce(new Error("Lost response"))
        .mockResolvedValueOnce({ success: false, outcome: "unknown", message: "ยังยืนยันไม่ได้อีกครั้ง" })
        .mockResolvedValueOnce({ success: false, message: "ไม่มีสิทธิ์เข้าถึง" });
    const onSuccess = vi.fn();
    const onAbandon = vi.fn();
    const onClose = vi.fn();
    render(<AddCounselingModal studentId="student" academicYearId="term" onClose={onClose} onSuccess={onSuccess} onAbandon={onAbandon} />);
    fireEvent.change(screen.getByRole("textbox", { name: /ครูที่พูดคุย/ }), { target: { value: "ครูทดสอบ" } });
    const summary = screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ });
    fireEvent.change(summary, { target: { value: "บันทึกทดสอบ" } });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกข้อมูล" }));
    const retry = await screen.findByRole("button", { name: "ลองส่งคำขอเดิม" });
    fireEvent.click(retry);
    await screen.findByText("ยังยืนยันไม่ได้อีกครั้ง");
    fireEvent.click(retry);
    await screen.findByText("ไม่มีสิทธิ์เข้าถึง");
    expect((summary as HTMLTextAreaElement).readOnly).toBe(true);
    expect(onSuccess).not.toHaveBeenCalled();
    const [original] = create.mock.calls[0];
    create.mockResolvedValueOnce({
        success: true,
        replayed: true,
        session: {
            ...original,
            academicYearId: "term",
            id: "saved",
            sessionNumber: 1,
            createdById: "teacher",
            createdAt: new Date(),
            updatedAt: new Date(),
        },
    });
    fireEvent.click(screen.getByRole("button", { name: "ลองส่งคำขอเดิม" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(create.mock.calls).toEqual([[original], [original], [original], [original]]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAbandon).not.toHaveBeenCalled();
});

it("allows correction after a definitive first-attempt counseling validation rejection", async () => {
    const create = vi.mocked(createCounselingSession);
    create.mockResolvedValueOnce({ success: false, message: "ข้อมูลการบันทึกคำปรึกษาไม่ถูกต้อง" })
        .mockResolvedValueOnce({ success: false, message: "ตรวจคำขอที่แก้แล้ว" });
    render(<AddCounselingModal studentId="student" onClose={vi.fn()} onSuccess={vi.fn()} onAbandon={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox", { name: /ครูที่พูดคุย/ }), { target: { value: "ครูทดสอบ" } });
    const summary = screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ });
    fireEvent.change(summary, { target: { value: "ข้อความเดิม" } });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกข้อมูล" }));
    await screen.findByText("ข้อมูลการบันทึกคำปรึกษาไม่ถูกต้อง");
    expect((summary as HTMLTextAreaElement).readOnly).toBe(false);
    fireEvent.change(summary, { target: { value: "ข้อความที่แก้แล้ว" } });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกข้อมูล" }));
    await screen.findByText("ตรวจคำขอที่แก้แล้ว");
    expect(create).toHaveBeenCalledTimes(2);
    const [original] = create.mock.calls[0];
    const [corrected] = create.mock.calls[1];
    expect(corrected).toEqual({ ...original, summary: "ข้อความที่แก้แล้ว", idempotencyKey: expect.any(String) });
    expect(corrected.idempotencyKey).not.toBe(original.idempotencyKey);
});

it("blocks a moved counseling context and retries with the original identity when it returns", async () => {
    const create = vi.mocked(createCounselingSession);
    create.mockRejectedValueOnce(new Error("Lost response"))
        .mockResolvedValueOnce({ success: false, outcome: "unknown", message: "ลองใหม่ได้" });
    const callbacks = { onClose: vi.fn(), onSuccess: vi.fn(), onAbandon: vi.fn() };
    const { rerender } = render(<AddCounselingModal studentId="student" academicYearId="term" {...callbacks} />);
    const name = screen.getByRole("textbox", { name: /ครูที่พูดคุย/ });
    fireEvent.change(name, { target: { value: "ครูทดสอบ" } });
    fireEvent.change(screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ }), { target: { value: "บันทึกทดสอบ" } });
    const form = name.closest("form");
    if (!form) throw new Error("Counseling form missing");
    fireEvent.submit(form);
    await screen.findByRole("button", { name: "ลองส่งคำขอเดิม" });
    for (const [student, term] of [["student", "other-term"], ["other-student", "term"]]) {
        rerender(<AddCounselingModal studentId={student} academicYearId={term} {...callbacks} />);
        expect(await screen.findByText(/บริบทของบันทึกเปลี่ยนแล้ว/)).toBeDefined();
        fireEvent.submit(form);
        expect(create).toHaveBeenCalledTimes(1);
    }
    rerender(<AddCounselingModal studentId="student" academicYearId="term" {...callbacks} />);
    fireEvent.click(screen.getByRole("button", { name: "ลองส่งคำขอเดิม" }));
    await screen.findByText("ลองใหม่ได้");
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
});

it.each([
    ["lost response", () => Promise.reject(new TypeError("Response lost"))],
    ["structured unconfirmed result", () => Promise.resolve({ status: "unconfirmed" })],
    ["missing visit ID", () => Promise.resolve({ status: "success" })],
    ["malformed visit ID", () => Promise.resolve({ status: "success", visitId: 123 })],
] as const)("returns to the visit list before another submission after %s", async (_, respond) => {
    // Exercise the runtime boundary even when the transport violates the TypeScript contract.
    vi.mocked(createHomeVisit).mockImplementationOnce(respond as typeof createHomeVisit);
    const onRefresh = vi.fn();
    const onClose = vi.fn();
    const onRecover = vi.fn();
    render(<AddHomeVisitModal studentId="student" onRefresh={onRefresh} onClose={onClose} onRecover={onRecover} />);
    const description = screen.getByRole("textbox", { name: /รายละเอียดการเยี่ยมบ้าน/ });
    fireEvent.change(description, { target: { value: "บันทึกทดสอบ" } });
    const form = description.closest("form");
    if (!form) throw new Error("Home visit form missing");
    fireEvent.submit(form);

    const review = await screen.findByRole("button", { name: "กลับไปตรวจสอบรายการ" });
    expect(document.activeElement).toBe(review);
    expect(screen.getByRole("alert").textContent).toContain("อาจบันทึกแล้ว");
    expect(description).toHaveProperty("disabled", true);
    expect(screen.queryByRole("button", { name: "บันทึกและเพิ่มรูปภาพ" })).toBeNull();
    fireEvent.submit(form);
    expect(createHomeVisit).toHaveBeenCalledTimes(1);

    fireEvent.click(review);
    expect(onRecover).toHaveBeenCalledTimes(1);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
});

function submitHomeVisitForm(text = "บันทึกทดสอบ"): HTMLFormElement {
    const description = screen.getByRole("textbox", { name: /รายละเอียดการเยี่ยมบ้าน/ });
    fireEvent.change(description, { target: { value: text } });
    const form = description.closest("form");
    if (!form) throw new Error("Home visit form missing");
    fireEvent.submit(form);
    return form;
}

it("recovers an uncertain home visit with the original request and continues to its photos", async () => {
    const create = vi.mocked(createHomeVisit);
    create.mockRejectedValueOnce(new Error("Lost response"))
        .mockResolvedValueOnce({ status: "unconfirmed" })
        .mockResolvedValueOnce({ status: "rejected", message: "ไม่มีสิทธิ์เข้าถึง" });
    const view = render(<AddHomeVisitModal studentId="student" academicYearId="term"
        onClose={vi.fn()} onRefresh={vi.fn()} onRecover={vi.fn()} />);
    const form = submitHomeVisitForm();
    const [original] = create.mock.calls[0];
    expect(original.idempotencyKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

    fireEvent.click(await screen.findByRole("button", { name: "ลองส่งคำขอเดิม" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    fireEvent.click(await screen.findByRole("button", { name: "ลองส่งคำขอเดิม" }));
    // A rejected retry does not prove that the first attempt was lost.
    await screen.findByText("ไม่มีสิทธิ์เข้าถึง");
    const description = screen.getByRole("textbox", { name: /รายละเอียดการเยี่ยมบ้าน/ });
    expect(description).toHaveProperty("disabled", true);
    expect(description).toHaveProperty("value", "บันทึกทดสอบ");
    fireEvent.submit(form);
    expect(create).toHaveBeenCalledTimes(3);

    const replay = Promise.withResolvers<Awaited<ReturnType<typeof createHomeVisit>>>();
    create.mockReturnValueOnce(replay.promise);
    const retry = screen.getByRole("button", { name: "ลองส่งคำขอเดิม" });
    // The original term stays bound to the request even if the page filter moves.
    view.rerender(<AddHomeVisitModal studentId="student" academicYearId="other-term"
        onClose={vi.fn()} onRefresh={vi.fn()} onRecover={vi.fn()} />);
    fireEvent.click(retry);
    fireEvent.click(retry);
    await act(async () => replay.resolve({
        status: "success", visitId: "original-visit", replayed: true,
        photos: [{ id: "p", fileName: "existing.png", fileUrl: "/existing.png", fileType: "image/png", fileSize: 1 }],
    }));
    expect(create.mock.calls).toEqual([[original], [original], [original], [original]]);
    expect(await screen.findByRole("dialog", { name: "เพิ่มรูปภาพ" })).toBeDefined();
    expect(screen.getByRole("img", { name: "existing.png" })).toBeDefined();

    vi.mocked(uploadHomeVisitPhoto).mockResolvedValueOnce({ success: false, message: "หยุดทดสอบ" });
    const picker = view.container.querySelector("input[type=file]");
    if (!picker) throw new Error("Photo picker missing");
    fireEvent.change(picker, { target: { files: [new File(["x"], "new.png", { type: "image/png" })] } });
    await screen.findByText("หยุดทดสอบ");
    expect(vi.mocked(uploadHomeVisitPhoto).mock.calls[0][0]).toBe("original-visit");
});

it.each(["conflict", "unavailable"] as const)("offers only the visit list after a retry returns %s", async (status) => {
    vi.mocked(createHomeVisit).mockResolvedValueOnce({ status: "unconfirmed" })
        .mockResolvedValueOnce({ status, message: "ใช้คำขอเดิมไม่ได้" });
    const onRecover = vi.fn();
    render(<AddHomeVisitModal studentId="student" onClose={vi.fn()} onRefresh={vi.fn()} onRecover={onRecover} />);
    const form = submitHomeVisitForm();
    fireEvent.click(await screen.findByRole("button", { name: "ลองส่งคำขอเดิม" }));
    await screen.findByText("ใช้คำขอเดิมไม่ได้");
    expect(screen.queryByRole("button", { name: "ลองส่งคำขอเดิม" })).toBeNull();
    fireEvent.submit(form);
    expect(createHomeVisit).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "กลับไปตรวจสอบรายการ" }));
    expect(onRecover).toHaveBeenCalledTimes(1);
});

it("uses a new key for each independent home visit and ignores a response after unmounting", async () => {
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof createHomeVisit>>>();
    vi.mocked(createHomeVisit).mockReturnValueOnce(pending.promise)
        .mockResolvedValueOnce({ status: "rejected", message: "ปฏิเสธ" });
    const modal = <AddHomeVisitModal studentId="student" onClose={vi.fn()} onRefresh={vi.fn()} onRecover={vi.fn()} />;
    const { unmount } = render(modal);
    submitHomeVisitForm();
    unmount();
    await act(async () => pending.resolve({ status: "success", visitId: "first" }));
    render(modal);
    submitHomeVisitForm();
    await screen.findByText("ปฏิเสธ");
    const [[first], [second]] = vi.mocked(createHomeVisit).mock.calls;
    expect(second).toEqual({ ...first, idempotencyKey: expect.any(String) });
    expect(second.idempotencyKey).not.toBe(first.idempotencyKey);
});

it("preserves the home visit draft after a confirmed rejection and accepts corrected input", async () => {
    vi.mocked(createHomeVisit)
        .mockResolvedValueOnce({ status: "rejected", message: "โปรดแก้ไขข้อมูล" })
        .mockResolvedValueOnce({ status: "success", visitId: "saved-visit" });
    render(<AddHomeVisitModal studentId="student" onClose={vi.fn()} onRefresh={vi.fn()} onRecover={vi.fn()} />);
    const description = screen.getByRole("textbox", { name: /รายละเอียดการเยี่ยมบ้าน/ });
    const form = description.closest("form");
    if (!form) throw new Error("Home visit form missing");
    fireEvent.change(description, { target: { value: "บันทึกทดสอบ" } });
    fireEvent.submit(form);
    expect((await screen.findByRole("alert")).textContent).toContain("โปรดแก้ไขข้อมูล");
    expect(description).toHaveProperty("value", "บันทึกทดสอบ");
    expect(description).toHaveProperty("disabled", false);
    fireEvent.change(description, { target: { value: "บันทึกทดสอบที่แก้ไข" } });
    fireEvent.submit(form);
    expect(await screen.findByRole("dialog", { name: "เพิ่มรูปภาพ" })).toBeDefined();
    expect(createHomeVisit).toHaveBeenLastCalledWith(expect.objectContaining({
        description: "บันทึกทดสอบที่แก้ไข",
    }));
});

it.each([1, 2])("reconciles authoritative page one with an explicit query retry from page %s", async (page) => {
    window.history.replaceState(null, "", `/students/student?year=term&tab=home-visits&round=2&note=keep${page === 2 ? "&homeVisitPage=2" : ""}#history`);
    vi.mocked(createHomeVisit).mockRejectedValueOnce(new Error("Lost response"));
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof getHomeVisits>>>();
    vi.mocked(getHomeVisits)
        .mockReturnValueOnce(pending.promise)
        .mockResolvedValueOnce({
            status: "success",
            data: {
                visits: [{
                    id: "committed-visit", visitNumber: 7, visitDate: new Date(),
                    description: "บันทึกล่าสุดที่จัดเก็บ", nextScheduledDate: null,
                    teacherName: "ครูทดสอบ", teacherRole: "ครูประจำชั้น",
                    createdAt: new Date(), photos: [],
                }],
                pagination: { page: 1, pageSize: 5, total: 7, totalPages: 2, hasNextPage: true, hasPreviousPage: false },
            },
        });
    const dateRange = { startDate: new Date("2026-05-01"), endDate: new Date("2026-10-31") };
    render(<HomeVisitTab studentId="student" academicYearId="term" dateRange={dateRange}
        visits={[]} pagination={{ page, pageSize: 5, total: 6, totalPages: 2, hasNextPage: page === 1, hasPreviousPage: page === 2 }}
    />);
    const add = screen.getByRole("button", { name: "เพิ่มบันทึกการเยี่ยมบ้าน" });
    fireEvent.click(add);
    const description = screen.getByRole("textbox", { name: /รายละเอียดการเยี่ยมบ้าน/ });
    const form = description.closest("form");
    if (!form) throw new Error("Home visit form missing");
    fireEvent.submit(form);
    fireEvent.click(await screen.findByRole("button", { name: "กลับไปตรวจสอบรายการ" }));
    const status = screen.getByRole("status", { name: "การตรวจสอบรายการเยี่ยมบ้าน" });
    expect(status.textContent).toContain("กำลังตรวจสอบ");
    expect(document.activeElement).toBe(status);
    expect(add).toHaveProperty("disabled", true);
    expect(getHomeVisits).toHaveBeenCalledExactlyOnceWith("student", { page: 1, pageSize: 5, academicYearId: "term", dateRange });

    await act(async () => {
        pending.resolve({ status: "transient_error", requestId: "recovery-error" });
    });
    expect((await screen.findByRole("alert")).textContent).toContain("recovery-error");
    expect(document.activeElement?.contains(screen.getByRole("alert"))).toBe(true);
    expect(add).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "โหลดข้อมูลอีกครั้ง" }));

    expect(await screen.findByText("บันทึกล่าสุดที่จัดเก็บ")).toBeDefined();
    expect(window.location.pathname + window.location.search + window.location.hash)
        .toBe("/students/student?year=term&tab=home-visits&round=2&note=keep#history");
    expect(screen.getByText("หน้า 1 จาก 2")).toBeDefined();
    expect(add).toHaveProperty("disabled", false);
    expect(createHomeVisit).toHaveBeenCalledTimes(1);
});

it("does not apply a late home visit recovery after leaving the tab", async () => {
    window.history.replaceState(null, "", "/students/student?tab=home-visits&homeVisitPage=2");
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof getHomeVisits>>>();
    vi.mocked(getHomeVisits).mockReturnValueOnce(pending.promise);
    vi.mocked(createHomeVisit).mockResolvedValueOnce({ status: "unconfirmed" });
    const view = render(<HomeVisitTab studentId="student" visits={[]} pagination={{
        page: 2, pageSize: 5, total: 6, totalPages: 2, hasNextPage: false, hasPreviousPage: true,
    }} />);
    fireEvent.click(screen.getByRole("button", { name: "เพิ่มบันทึกการเยี่ยมบ้าน" }));
    const form = screen.getByRole("textbox", { name: /รายละเอียดการเยี่ยมบ้าน/ }).closest("form");
    if (!form) throw new Error("Home visit form missing");
    fireEvent.submit(form);
    fireEvent.click(await screen.findByRole("button", { name: "กลับไปตรวจสอบรายการ" }));
    expect(getHomeVisits).toHaveBeenCalledTimes(1);

    view.unmount();
    window.history.replaceState(null, "", "/students/other?tab=home-visits&homeVisitPage=2");
    await act(async () => {
        pending.resolve({
            status: "empty",
            data: { visits: [], pagination: {
                page: 1, pageSize: 5, total: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false,
            } },
        });
    });
    expect(window.location.pathname + window.location.search).toBe("/students/other?tab=home-visits&homeVisitPage=2");
});

it("retains the home visit across a failed photo upload and retries with the same request ID", async () => {
    vi.mocked(createHomeVisit).mockResolvedValue({ status: "success", visitId: "saved-visit" });
    type UploadResult = Awaited<ReturnType<typeof uploadHomeVisitPhoto>>;
    const initialUpload = Promise.withResolvers<UploadResult>();
    const retryUpload = Promise.withResolvers<UploadResult>();
    vi.mocked(uploadHomeVisitPhoto)
        .mockReturnValueOnce(initialUpload.promise)
        .mockReturnValueOnce(retryUpload.promise)
        .mockResolvedValueOnce({
            success: true,
            photo: { id: "photo", fileName: "synthetic.png", fileUrl: "/fixture.png" },
            message: "อัปโหลดสำเร็จ",
        });
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    const { container } = render(
        <AddHomeVisitModal studentId="student" onClose={onClose} onRefresh={onSuccess} onRecover={vi.fn()} />,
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
    const tile = screen.getByRole("button", { name: "เพิ่มรูป" });
    expect(tile).toHaveProperty("disabled", false);
    fireEvent.change(picker, { target: { files: [new File(["test"], "synthetic.png", { type: "image/png" })] } });
    expect(screen.getByRole("button", { name: "กำลังอัปโหลด…", busy: true })).toBe(tile);
    expect(tile).toHaveProperty("disabled", true);
    expect(tile.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");

    await act(async () => initialUpload.resolve({ success: false, message: "ลองอีกครั้ง", retryable: true }));
    expect(screen.getByRole("alert").textContent).toBe("ลองอีกครั้ง");
    expect(screen.getByRole("button", { name: "เพิ่มรูป", busy: false })).toHaveProperty("disabled", false);
    const retry = screen.getByRole("button", { name: "ลองอัปโหลดรูปเดิมอีกครั้ง" });
    fireEvent.click(retry);
    fireEvent.click(retry);
    expect(screen.getByRole("button", { name: "กำลังอัปโหลดรูปภาพ…", busy: true })).toBe(retry);
    expect(retry).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "เพิ่มรูป", busy: false })).toHaveProperty("disabled", true);
    await act(async () => retryUpload.reject(new Error("อัปโหลดขัดข้อง")));
    expect(screen.getByRole("alert").textContent).toContain("ยังยืนยันผลการอัปโหลดไม่ได้");
    expect(uploadHomeVisitPhoto).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "ลองอัปโหลดรูปเดิมอีกครั้ง", busy: false }));
    await screen.findByRole("img", { name: "synthetic.png" });
    expect(screen.getByRole("button", { name: "เพิ่มรูป", busy: false })).toHaveProperty("disabled", false);
    expect(screen.queryByRole("button", { name: "ลองอัปโหลดรูปเดิมอีกครั้ง" })).toBeNull();
    const calls = vi.mocked(uploadHomeVisitPhoto).mock.calls;
    expect(calls.map(([visitId]) => visitId)).toEqual(["saved-visit", "saved-visit", "saved-visit"]);
    const requestIds = calls.map(([, data]) => data.get("uploadRequestId"));
    expect(requestIds[0]).toBeTruthy();
    expect(requestIds).toEqual([requestIds[0], requestIds[0], requestIds[0]]);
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
            activityProgressId="progress" activityNumber={1} activityTitle="กิจกรรมทดสอบ" riskLevel="yellow" savedAssessment={NEW_ASSESSMENT} />,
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
            riskLevel="yellow" savedAssessment={NEW_ASSESSMENT} phqResultId="assessment" returnContext={{ year: "year:2569" }} />,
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
    }, NEW_ASSESSMENT.updatedAt);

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

it("keeps a worksheet retry busy while the new-file action is unavailable", () => {
    const retry = vi.fn(async () => {});
    const onFileSelect = vi.fn();
    const props = {
        currentProgress: { id: "fixture", activityNumber: 1, status: "in_progress", scheduledDate: null, worksheetUploads: [] },
        currentActivityNumber: 1,
        riskLevel: "yellow" as const,
        canRetryUpload: true,
        confirmingComplete: false,
        onFileSelect,
        onRetryUpload: retry,
        onRemove: vi.fn(async () => null),
        onConfirmComplete: vi.fn(async () => {}),
        onPreview: vi.fn(),
    };
    const { rerender } = render(<UploadSection {...props} uploading={null} />);
    fireEvent.click(screen.getByRole("button", { name: "ลองอัปโหลดไฟล์เดิมอีกครั้ง" }));
    rerender(<UploadSection {...props} uploading="fixture" />);
    const pending = screen.getByRole<HTMLButtonElement>("button", { name: "กำลังอัปโหลด…" });
    const picker = screen.getByRole<HTMLButtonElement>("button", { name: /อัปโหลดใบงานที่/ });
    expect(pending.disabled).toBe(true);
    expect(pending.getAttribute("aria-busy")).toBe("true");
    expect(picker.disabled).toBe(true);
    expect(picker.getAttribute("aria-busy")).toBe("false");
    fireEvent.click(pending);
    fireEvent.click(picker);
    expect(retry).toHaveBeenCalledOnce();
    expect(onFileSelect).not.toHaveBeenCalled();
});
