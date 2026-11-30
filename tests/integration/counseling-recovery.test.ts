// @vitest-environment jsdom

import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { cleanupAll } from "./helpers/cleanup";
import { createMockUsers, mockSession, setupAuthMocks } from "./helpers/auth-mock";
import {
    createTestAcademicYear,
    createTestPhqResult,
    createTestSchool,
    createTestStudent,
    createTestTeacher,
    createTestUser,
} from "./helpers/seed";

setupAuthMocks();

type CounselingActions = typeof import("@/lib/actions/counseling.actions");
vi.mock("@/lib/actions/counseling.actions", async (importOriginal) => {
    const actual = await importOriginal<CounselingActions>();
    return { ...actual, createCounselingSession: vi.fn(actual.createCounselingSession) };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const { AddCounselingModal } = await import("@/components/student/counseling/AddCounselingModal");
const { createCounselingSession } = await import("@/lib/actions/counseling.actions");
const realAction = (await vi.importActual<CounselingActions>("@/lib/actions/counseling.actions")).createCounselingSession;
const submitCounseling = vi.mocked(createCounselingSession);
const { classTeacher } = createMockUsers("counseling-recovery");
const keys = new Set<string>();
const advisoryClass = "ม.2/5";
let academicYearId: string;
let schoolId: string;

beforeAll(async () => {
    // jsdom lacks the native dialog top layer.
    Object.defineProperties(HTMLDialogElement.prototype, {
        showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
        close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
    });
    const school = await createTestSchool();
    schoolId = school.id;
    await createTestUser(classTeacher, schoolId);
    await createTestTeacher(classTeacher.id, { advisoryClass });
    const term = await createTestAcademicYear({
        year: 2577,
        startDate: new Date("2034-05-01"),
        endDate: new Date("2034-10-31"),
    });
    academicYearId = term.id;
    mockSession(classTeacher);
});

afterEach(() => {
    cleanup();
    submitCounseling.mockClear();
});

afterAll(async () => {
    await prisma.counselingCreationReceipt.deleteMany({ where: { key: { in: [...keys] } } });
    await cleanupAll();
});

function fillCounselingForm(): HTMLFormElement {
    const name = screen.getByRole("textbox", { name: /ครูที่พูดคุย/ });
    const form = name.closest("form");
    if (!form) throw new Error("Counseling form missing");
    fireEvent.change(form.elements.namedItem("sessionDate") as HTMLInputElement, { target: { value: "2034-06-01" } });
    fireEvent.change(name, { target: { value: "ครูทดสอบ" } });
    fireEvent.change(screen.getByRole("textbox", { name: /สรุปประเด็นที่พูดคุย/ }), { target: { value: "บันทึกสังเคราะห์" } });
    return form;
}

it("keeps a deleted counseling request consumed until abandonment and an intentional new creation", async () => {
    const student = await createTestStudent(schoolId, { class: advisoryClass });
    const studentId = student.id;
    await createTestPhqResult(studentId, academicYearId, classTeacher.id);
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    const onAbandon = vi.fn();
    const modal = createElement(AddCounselingModal, { studentId, academicYearId, onClose, onSuccess, onAbandon });
    const renderResult = render(modal);
    const form = fillCounselingForm();
    submitCounseling.mockImplementation(async (request) => {
        keys.add(request.idempotencyKey);
        return realAction(request);
    });
    submitCounseling.mockImplementationOnce(async (request) => {
        keys.add(request.idempotencyKey);
        const result = await realAction(request);
        expect(result.success).toBe(true);
        throw new Error("Synthetic response loss after commit");
    });

    fireEvent.submit(form);
    await screen.findByText(/ยังยืนยันผลการบันทึกไม่ได้/);
    const [original] = submitCounseling.mock.calls[0];
    const where = { studentId };
    const committed = await prisma.counselingSession.findFirstOrThrow({ where });
    const receipts = { sessionId: committed.id };
    await expect(prisma.counselingSession.count({ where })).resolves.toBe(1);
    await expect(prisma.counselingCreationReceipt.count({ where: receipts })).resolves.toBe(1);

    const deletedAt = new Date();
    await prisma.counselingSession.update({ where: { id: committed.id }, data: { deletedAt } });
    fireEvent.click(screen.getByRole("button", { name: "ลองส่งคำขอเดิม" }));
    await screen.findByText(/รายการไม่พร้อมใช้งาน/);
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(submitCounseling.mock.calls).toEqual([[original], [original]]);
    expect(onSuccess).not.toHaveBeenCalled();
    await expect(prisma.counselingSession.count({ where })).resolves.toBe(1);
    await expect(prisma.counselingSession.count({ where: { ...where, deletedAt: null } })).resolves.toBe(0);
    expect(keys.size).toBe(1);
    await expect(prisma.counselingCreationReceipt.count({ where: receipts })).resolves.toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "ละทิ้งคำขอนี้" }));
    fireEvent.click(screen.getByRole("button", { name: "ละทิ้งคำขอ" }));
    expect(onAbandon).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSuccess).not.toHaveBeenCalled();
    renderResult.unmount();
    render(modal);
    const newForm = fillCounselingForm();
    fireEvent.submit(newForm);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(submitCounseling).toHaveBeenCalledTimes(3);
    const [intentional] = submitCounseling.mock.calls[2];
    expect(intentional).toEqual({ ...original, idempotencyKey: expect.any(String) });
    expect(intentional.idempotencyKey).not.toBe(original.idempotencyKey);
    await expect(prisma.counselingSession.count({ where })).resolves.toBe(2);
    await expect(prisma.counselingSession.count({ where: { ...where, deletedAt: null } })).resolves.toBe(1);
    await expect(prisma.counselingCreationReceipt.count({ where: { key: { in: [...keys] } } })).resolves.toBe(2);
    await expect(prisma.counselingSession.findUnique({ where: { id: committed.id } })).resolves.toMatchObject({ deletedAt });
});
