// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { SignInForm } from "@/components/auth/SignInForm";

const mocks = vi.hoisted(() => ({
    push: vi.fn(),
    refresh: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
}));

vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("@/lib/actions/forgot-password.actions", () => ({
    requestPasswordReset: mocks.requestPasswordReset,
    resetPassword: mocks.resetPassword,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

describe("mobile authentication forms", () => {
    it("keeps sign-in pending through one request and announces the failure", async () => {
        const response = Promise.withResolvers<Response>();
        const fetch = vi.fn().mockReturnValue(response.promise);
        vi.stubGlobal("fetch", fetch);
        render(<SignInForm />);

        const email = screen.getByLabelText("อีเมล");
        const password = screen.getByLabelText("รหัสผ่าน");
        const submit = screen.getByRole<HTMLButtonElement>("button", { name: "เข้าสู่ระบบ" });
        fireEvent.change(email, { target: { value: "fixture@example.invalid" } });
        fireEvent.change(password, { target: { value: "synthetic-fixture" } });
        const form = submit.form;
        if (!form) throw new Error("Expected a native sign-in form");
        fireEvent.submit(form);
        fireEvent.submit(form);

        await waitFor(() => expect(submit.disabled).toBe(true));
        expect(submit.getAttribute("aria-busy")).toBe("true");
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("link", { name: "ลืมรหัสผ่าน?" }).getAttribute("href"))
            .toBe("/forgot-password");

        response.resolve(new Response(JSON.stringify({ message: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" }), { status: 401 }));
        expect((await screen.findByRole("status")).textContent).toBe("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
        expect(submit.disabled).toBe(false);
        expect(mocks.push).not.toHaveBeenCalled();
    });

    it("focuses the recovery confirmation after replacing the form", async () => {
        mocks.requestPasswordReset.mockResolvedValue({ success: true, message: "ส่งลิงก์แล้ว" });
        render(<ForgotPasswordForm />);

        const input = screen.getByRole("textbox", { name: "อีเมล" });
        fireEvent.change(input, { target: { value: "fixture@example.invalid" } });
        fireEvent.click(screen.getByRole("button", { name: /ส่งลิงก์/ }));

        const heading = await screen.findByRole("heading", { name: "ส่งลิงก์แล้ว" });
        expect(document.activeElement).toBe(heading);
        expect(screen.getByRole("link", { name: "กลับไปหน้าเข้าสู่ระบบ" }).getAttribute("href"))
            .toBe("/signin");
    });

    it("associates the password requirement with the reset field before an error", () => {
        render(<ResetPasswordForm token="synthetic-fixture" />);
        const password = screen.getByLabelText("รหัสผ่านใหม่", { exact: true });
        const description = password.getAttribute("aria-describedby");
        expect(description && document.getElementById(description)?.textContent)
            .toBe("อย่างน้อย 6 ตัวอักษร");
        expect(password.getAttribute("autocomplete")).toBe("new-password");
    });

    it("toggles each reset field without submitting or clearing its value", () => {
        render(<ResetPasswordForm token="synthetic-fixture" />);
        const password = screen.getByLabelText<HTMLInputElement>("รหัสผ่านใหม่", { exact: true });
        const confirmation = screen.getByLabelText<HTMLInputElement>("ยืนยันรหัสผ่านใหม่", { exact: true });
        const show = screen.getByRole("button", { name: "แสดงรหัสผ่านใหม่" });
        fireEvent.change(password, { target: { value: "synthetic-fixture" } });
        fireEvent.click(show);

        expect(show.getAttribute("aria-pressed")).toBe("true");
        expect(password.type).toBe("text");
        expect(confirmation.type).toBe("password");
        fireEvent.click(show);
        expect(password.type).toBe("password");
        expect(password.value).toBe("synthetic-fixture");
        expect(mocks.resetPassword).not.toHaveBeenCalled();
    });
});
