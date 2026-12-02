// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SchoolSetupWizard } from "@/components/school/setup/SchoolSetupWizard";

const mocks = vi.hoisted(() => ({ saveOnboardingProgress: vi.fn(), completeOnboarding: vi.fn() }));

vi.mock("@/lib/actions/onboarding.actions", () => mocks);
vi.mock("@/lib/actions/school-setup.actions", () => ({ createSchoolAndLink: vi.fn() }));
vi.mock("@/components/school/classes", () => ({ ClassListEditor: () => null }));
vi.mock("@/components/school/roster", () => ({ TeacherRosterEditor: () => null }));

afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

function currentStep(): string | null | undefined {
    const steps = screen.getByRole("navigation", { name: "ขั้นตอนการตั้งค่าเริ่มต้น" });
    return within(steps).getAllByRole("listitem")
        .find((item) => item.getAttribute("aria-current") === "step")?.textContent;
}

describe("school setup navigation", () => {
    it("keeps the current step and disables navigation until progress is saved", async () => {
        const progress = Promise.withResolvers<{ success: true }>();
        mocks.saveOnboardingProgress.mockReturnValue(progress.promise);
        render(<SchoolSetupWizard initialStep={2} currentAcademicYear={null} />);
        const next = screen.getByRole<HTMLButtonElement>("button", { name: "ถัดไป" });
        const back = screen.getByRole<HTMLButtonElement>("button", { name: "ย้อนกลับ" });

        expect(currentStep()).toBe("รายชื่อครู");
        fireEvent.click(next);
        expect(next.disabled).toBe(true);
        expect(next.getAttribute("aria-busy")).toBe("true");
        expect(back.disabled).toBe(true);
        expect(back.getAttribute("aria-busy")).toBe("false");
        fireEvent.click(next);
        expect(currentStep()).toBe("รายชื่อครู");
        expect(mocks.saveOnboardingProgress).toHaveBeenCalledExactlyOnceWith({ status: "ROSTER_PENDING" });

        progress.resolve({ success: true });
        await waitFor(() => expect(currentStep()).toBe("สรุป"));
    });

    it("shows pending only on the backward navigation that requested the change", async () => {
        const progress = Promise.withResolvers<{ success: true }>();
        mocks.saveOnboardingProgress.mockReturnValue(progress.promise);
        render(<SchoolSetupWizard initialStep={2} currentAcademicYear={null} />);
        const next = screen.getByRole<HTMLButtonElement>("button", { name: "ถัดไป" });
        const back = screen.getByRole<HTMLButtonElement>("button", { name: "ย้อนกลับ" });
        fireEvent.click(back);
        expect(back.getAttribute("aria-busy")).toBe("true");
        expect(next.disabled).toBe(true);
        expect(next.getAttribute("aria-busy")).toBe("false");
        fireEvent.click(next);
        expect(mocks.saveOnboardingProgress).toHaveBeenCalledOnce();
        progress.resolve({ success: true });
        await waitFor(() => expect(currentStep()).toBe("ห้องเรียน"));
    });

    it("keeps the summary and re-enables completion after a rejected request", async () => {
        mocks.completeOnboarding.mockRejectedValue(new Error("Network failure"));
        render(<SchoolSetupWizard initialStep={3} initialSchoolInfo={{ name: "โรงเรียนตัวอย่าง" }} currentAcademicYear={null} />);
        const finish = screen.getByRole<HTMLButtonElement>("button", { name: "เสร็จสิ้นและเข้าสู่ระบบ" });
        fireEvent.click(finish);

        expect((await screen.findByRole("alert")).textContent).toContain("กรุณาลองใหม่อีกครั้ง");
        expect(currentStep()).toBe("สรุป");
        expect(finish.disabled).toBe(false);
    });
});
