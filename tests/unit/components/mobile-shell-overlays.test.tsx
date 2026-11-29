// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PreviewModal } from "@/components/activity/ActivityWorkspace/components/PreviewModal";
import { StudentProfileEditModal } from "@/components/student/profile/StudentProfileEditModal";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/actions/student/mutations", () => ({ updateStudentProfile: vi.fn() }));

const overlay = "[data-mobile-shell-overlay]";

describe("protected mobile shell overlay registration", () => {
    it("registers the uploaded-file preview only while a file is selected", async () => {
        const onClose = vi.fn();
        const { rerender } = render(<PreviewModal file={null} onClose={onClose} />);
        expect(document.querySelector(overlay)).toBeNull();

        rerender(<PreviewModal file={{ name: "ใบงาน.png", url: "/fixture.png" }} onClose={onClose} />);
        expect(screen.getByRole("img", { name: "ใบงาน.png" }).closest(overlay)).toBeTruthy();
        await userEvent.click(screen.getByRole("button"));
        expect(onClose).toHaveBeenCalledOnce();

        rerender(<PreviewModal file={null} onClose={onClose} />);
        expect(document.querySelector(overlay)).toBeNull();
    });

    it("registers the profile overlay only while the portaled editor is open", async () => {
        const user = userEvent.setup();
        const props = {
            student: { id: "student-1", firstName: "นักเรียน", lastName: "ตัวอย่าง", class: "ม.1/1" },
            activePhqResultId: "assessment-1",
            onClose: vi.fn(),
            onSaved: vi.fn(),
        };
        const { rerender } = render(<StudentProfileEditModal {...props} isOpen={false} />);
        expect(document.querySelector(overlay)).toBeNull();

        rerender(<StudentProfileEditModal {...props} isOpen />);
        expect(screen.getByRole("button", { name: "ยกเลิก" }).closest(overlay)?.parentElement).toBe(document.body);
        await user.click(screen.getByRole("button", { name: "ยกเลิก" }));
        expect(props.onClose).toHaveBeenCalledOnce();

        rerender(<StudentProfileEditModal {...props} isOpen={false} />);
        expect(document.querySelector(overlay)).toBeNull();
    });
});
