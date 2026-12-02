// @vitest-environment jsdom

import { useState } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    StudentProfileFields,
    type StudentProfileFormState,
} from "@/components/student/profile/StudentProfileEditFields";
import { SystemEditForm } from "@/components/admin/system/SystemEditForm";
import { getSystemAdminStudentIdentifier, updateSystemAdminStudent } from "@/lib/actions/system-admin.actions";
import { StudentIdentifierEditor } from "@/components/student/profile/StudentIdentifierEditor";
import { getStudentIdentifierForEdit, updateStudentIdentifier } from "@/lib/actions/student/mutations";
import type { StudentEntityResult } from "@/lib/actions/system-admin/types";

vi.mock("@/lib/actions/system-admin.actions", () => ({
    getSystemAdminStudentIdentifier: vi.fn(),
    updateSystemAdminSchool: vi.fn(),
    updateSystemAdminStudent: vi.fn(),
}));

vi.mock("@/lib/actions/student/mutations", () => ({
    getStudentIdentifierForEdit: vi.fn(),
    updateStudentIdentifier: vi.fn(),
}));

vi.mock("sonner", () => ({
    toast: { error: vi.fn(), success: vi.fn() },
}));

const BASE_FORM: StudentProfileFormState = {
    studentId: "1001",
    firstName: "สมชาย",
    lastName: "ใจดี",
    gender: "MALE",
    age: "13",
    class: "ม.1/1",
    status: "ACTIVE",
};

function StudentProfileHarness() {
    const [form, setForm] = useState(BASE_FORM);

    return (
        <StudentProfileFields
            form={form}
            isProfileLocked={false}
            isPending={false}
            updateField={(field, value) => {
                setForm((current) => ({ ...current, [field]: value }));
            }}
        />
    );
}

function createStudentEntity(): StudentEntityResult {
    return {
        type: "student",
        id: "student-1",
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
        studentId: "1001",
        firstName: "สมชาย",
        lastName: "ใจดี",
        nationalIdMasked: "G********9012",
        gender: "MALE",
        age: 13,
        class: "ม.1/1",
        status: "ACTIVE",
        disabledAt: null,
        isTestData: false,
        schoolId: "school-1",
        schoolName: "โรงเรียนทดสอบ",
        schoolDisabledAt: null,
        schoolIsTestData: false,
        classOptions: [{ id: "class-1", name: "ม.1/1" }],
    };
}

function getNationalIdInput(): HTMLInputElement {
    return screen.getByLabelText("เลขประจำตัวประชาชน / G-Code") as HTMLInputElement;
}

describe("national ID input interactions", () => {
    beforeEach(() => vi.clearAllMocks());

    async function openIdentifierEditor(user: ReturnType<typeof userEvent.setup>): Promise<HTMLInputElement> {
        vi.mocked(getStudentIdentifierForEdit).mockResolvedValue({ success: true, masked: "G********9012", updatedAt: "2026-01-01T00:00:00.000Z" });
        render(<StudentIdentifierEditor studentId="student-1" activePhqResultId="phq-1" />);
        await user.click(screen.getByRole("button", { name: "จัดการเลขประจำตัว" }));
        return await screen.findByLabelText("เลขประจำตัวประชาชน / G-Code") as HTMLInputElement;
    }

    it("keeps the identifier field out of the general profile form", () => {
        render(<StudentProfileHarness />);
        expect(screen.queryByLabelText(/เลขบัตรประชาชน|เลขประจำตัว/)).toBeNull();
    });

    it("keeps the editor closed on a failed load and disables repeated requests while pending", async () => {
        let finishLoad: (result: Awaited<ReturnType<typeof getStudentIdentifierForEdit>>) => void = () => {};
        vi.mocked(getStudentIdentifierForEdit).mockReturnValueOnce(new Promise((resolve) => { finishLoad = resolve; }));
        const user = userEvent.setup();
        render(<StudentIdentifierEditor studentId="student-1" activePhqResultId="phq-1" />);
        await user.click(screen.getByRole("button", { name: "จัดการเลขประจำตัว" }));
        const load = screen.getByRole<HTMLButtonElement>("button", { name: "กำลังโหลดเลขประจำตัว…" });
        expect(load.disabled).toBe(true);
        expect(load.getAttribute("aria-busy")).toBe("true");

        await act(async () => finishLoad({ success: false, message: "ไม่สามารถโหลดข้อมูลเลขประจำตัวได้" }));
        expect(toast.error).toHaveBeenCalledWith("ไม่สามารถโหลดข้อมูลเลขประจำตัวได้");
        expect(screen.queryByLabelText("เลขประจำตัวประชาชน / G-Code")).toBeNull();
        expect(screen.getByRole<HTMLButtonElement>("button", { name: "จัดการเลขประจำตัว" }).disabled).toBe(false);
    });

    it("keeps the entire invalid typed value and submits only a corrected G-Code", async () => {
        vi.mocked(updateStudentIdentifier).mockResolvedValue({ success: true, message: "บันทึกแล้ว" });
        const user = userEvent.setup();
        const input = await openIdentifierEditor(user);
        expect(input.value).toBe("");
        expect(input.hasAttribute("maxlength")).toBe(false);
        expect(screen.getByText("เลขปัจจุบัน G********9012")).toBeTruthy();

        await user.selectOptions(screen.getByRole("combobox"), "CORRECTION");
        await user.type(input, "g1234567890123");
        expect(input.value).toBe("G1234567890123");
        const submit = screen.getByRole<HTMLButtonElement>("button", { name: "บันทึกเลขประจำตัว" });
        expect(submit.disabled).toBe(true);
        expect(updateStudentIdentifier).not.toHaveBeenCalled();

        await user.type(input, "{Backspace}");
        await user.click(submit);
        expect(updateStudentIdentifier).toHaveBeenCalledWith("student-1", {
            nationalId: "G123456789012", expectedUpdatedAt: "2026-01-01T00:00:00.000Z", reason: "CORRECTION",
        }, { activePhqResultId: "phq-1" });
    });

    it("rejects the complete overlength clipboard value and supports formatted selection replacement", async () => {
        const user = userEvent.setup();
        const input = await openIdentifierEditor(user);

        await user.click(input);
        await user.paste("g123-4567 89012-3");
        expect(input.value).toBe("");
        expect(input.getAttribute("aria-invalid")).toBe("true");
        await user.paste("g123-4567 89012");
        expect(input.value).toBe("G123456789012");
        input.setSelectionRange(4, 8);
        await user.paste("43-21");
        expect(input.value).toBe("G123432189012");
    });

    it.each(["save", "clear"] as const)("keeps only the identifier %s action busy and restores it after rejection", async (mode) => {
        const request = Promise.withResolvers<Awaited<ReturnType<typeof updateStudentIdentifier>>>();
        vi.mocked(updateStudentIdentifier).mockReturnValueOnce(request.promise);
        const user = userEvent.setup();
        const input = await openIdentifierEditor(user);
        const reason = screen.getByRole("combobox", { name: "เหตุผลที่เปลี่ยนเลขประจำตัว" });
        if (mode === "clear") {
            await user.click(screen.getByRole("button", { name: "ล้างเลขประจำตัว" }));
        } else {
            await user.type(input, "G123456789012");
        }
        await user.selectOptions(reason, mode === "clear" ? "VERIFIED_REMOVAL" : "CORRECTION");
        const button = screen.getByRole<HTMLButtonElement>("button", { name: mode === "clear" ? "ยืนยันการล้างเลข" : "บันทึกเลขประจำตัว" });
        await user.click(button);
        expect(button.disabled).toBe(true);
        expect(button.getAttribute("aria-busy")).toBe("true");
        const cancel = screen.getByRole<HTMLButtonElement>("button", { name: "ยกเลิก" });
        expect(cancel.disabled).toBe(true);
        expect(cancel.getAttribute("aria-busy")).not.toBe("true");
        await user.click(button);
        expect(updateStudentIdentifier).toHaveBeenCalledOnce();
        await act(async () => request.reject(new Error("offline")));
        expect(button.disabled).toBe(false);
        expect(button.getAttribute("aria-busy")).toBe("false");
    });

    it("asks for explicit confirmation before sending a null identifier", async () => {
        vi.mocked(updateStudentIdentifier).mockResolvedValue({ success: true, message: "บันทึกแล้ว" });
        const user = userEvent.setup();
        await openIdentifierEditor(user);
        const reason = screen.getByRole("combobox", { name: "เหตุผลที่เปลี่ยนเลขประจำตัว" });
        await user.selectOptions(reason, "CORRECTION");
        await user.click(screen.getByRole("button", { name: "ล้างเลขประจำตัว" }));
        expect(updateStudentIdentifier).not.toHaveBeenCalled();
        await user.click(screen.getByRole("button", { name: "ยืนยันการล้างเลข" }));
        expect(updateStudentIdentifier).not.toHaveBeenCalled();
        expect(screen.queryByRole("option", { name: "แก้ไขตามทะเบียนนักเรียน" })).toBeNull();
        await user.selectOptions(reason, "VERIFIED_REMOVAL");
        await user.click(screen.getByRole("button", { name: "ยืนยันการล้างเลข" }));
        expect(updateStudentIdentifier).toHaveBeenCalledWith("student-1", {
            nationalId: null, expectedUpdatedAt: "2026-01-01T00:00:00.000Z",
            reason: "VERIFIED_REMOVAL",
        }, { activePhqResultId: "phq-1" });
    });

    it.each(["unchanged", "corrected", "cleared"])("submits a current identifier as %s in the system admin form", async (mode) => {
        vi.mocked(getSystemAdminStudentIdentifier).mockResolvedValue({
            status: "success", data: { nationalId: "G123456789012" },
        });
        vi.mocked(updateSystemAdminStudent).mockResolvedValue({ success: true, message: "บันทึกแล้ว", updated: createStudentEntity() });
        const user = userEvent.setup();
        render(
            <SystemEditForm
                entity={createStudentEntity()}
                onSaved={vi.fn()}
                onCancel={vi.fn()}
            />,
        );
        expect(screen.getByText("G********9012")).toBeTruthy();
        expect(screen.queryByLabelText("เลขประจำตัวประชาชน / G-Code")).toBeNull();
        await user.click(screen.getByRole("button", { name: "เปิดเลขประจำตัวเพื่อแก้ไข" }));
        const input = getNationalIdInput();

        expect(input.value).toBe("G123456789012");
        expect(input.hasAttribute("maxlength")).toBe(false);
        await user.type(screen.getByLabelText("ชื่อ", { exact: true }), "ดี");
        await user.type(screen.getByLabelText("เหตุผลการแก้ไข (บังคับ)"), "ตรวจสอบทะเบียนแล้ว");
        const save = screen.getByRole("button", { name: "บันทึกการแก้ไข" });
        if (mode === "corrected") {
            await user.click(input);
            input.select();
            await user.paste("g987-6543-21098-7");
            expect(input.value).toBe("G123456789012");
            await user.click(save);
            expect(updateSystemAdminStudent).not.toHaveBeenCalled();
            await user.click(input);
            input.select();
            await user.paste("g987-6543-21098");
            expect(input.value).toBe("G987654321098");
        } else if (mode === "cleared") {
            await user.clear(input);
        }
        await user.click(save);
        const [request] = vi.mocked(updateSystemAdminStudent).mock.calls[0];
        expect(request).toMatchObject({ firstName: "สมชายดี", expectedUpdatedAt: "2026-01-01T00:00:00.000Z" });
        if (mode === "unchanged") expect(request).not.toHaveProperty("nationalId");
        else expect(request).toHaveProperty("nationalId", mode === "cleared" ? null : "G987654321098");
    });
});
