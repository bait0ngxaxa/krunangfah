// @vitest-environment jsdom

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { ClassListEditor } from "@/components/school/classes";
import type { AcademicYearOption } from "@/components/school/classes";
import type { ClassActionResponse } from "@/types/school-setup.types";

const mocks = vi.hoisted(() => ({
    addSchoolClass: vi.fn(),
    removeSchoolClass: vi.fn(),
    updateSchoolClassStudentCount: vi.fn(),
    getSchoolClasses: vi.fn(),
    getArchivedSchoolClassNames: vi.fn(),
}));

vi.mock("@/lib/actions/school-setup.actions", () => mocks);
vi.mock("next/navigation", () => ({
    useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({
    toast: {
        success: vi.fn(),
        error: vi.fn(),
        warning: vi.fn(),
        info: vi.fn(),
    },
}));

const TERMS: AcademicYearOption[] = [
    { id: "term-current", year: 2569, semester: 2, isCurrent: true },
];
const RESTORE_LIST = "เคยลบไว้ · จะกู้คืนพร้อมข้อมูลเทอมก่อน";

function added(name: string, count: number): ClassActionResponse {
    return {
        success: true,
        message: "เพิ่มห้องเรียนสำเร็จ",
        data: { id: `id-${name}`, name, expectedStudentCount: count },
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    mocks.getArchivedSchoolClassNames.mockResolvedValue({
        status: "success",
        data: ["ม.3/2"],
    });
});

describe("ClassListEditor bulk add with an archived name", () => {
    it("reports the restored class apart from added ones, also after a retry", async () => {
        mocks.addSchoolClass.mockImplementation(
            async (name: string, count: number) =>
                name === "ม.3/3"
                    ? { success: false, message: "เกิดข้อผิดพลาดในการเพิ่มห้องเรียน" }
                    : added(name, count),
        );
        render(<ClassListEditor initialClasses={[]} academicYears={TERMS} />);
        const user = userEvent.setup();
        await user.type(screen.getByLabelText("ระดับชั้น"), "ม.3");
        await user.type(screen.getByLabelText("จำนวนทับ"), "3");
        await user.type(screen.getByLabelText("นร./ห้อง *"), "30");
        await waitFor(() =>
            expect(screen.getByRole("list", { name: RESTORE_LIST })).toBeTruthy(),
        );

        await user.click(screen.getByRole("button", { name: "สร้าง 3 ห้อง" }));

        const block = screen.getByRole("status");
        expect(within(block).getByText("เพิ่มแล้ว 1 ห้อง: ม.3/1")).toBeTruthy();
        expect(within(block).getByText("กู้คืนแล้ว 1 ห้อง: ม.3/2")).toBeTruthy();
        expect(within(block).getByText("ไม่สำเร็จ 1 ห้อง:")).toBeTruthy();
        expect(toast.warning).toHaveBeenCalledWith(
            "สร้างสำเร็จ 1 ห้อง กู้คืน 1 ห้อง ไม่สำเร็จ 1 ห้อง",
        );

        mocks.addSchoolClass.mockImplementation(async (name: string, count: number) =>
            added(name, count),
        );
        await user.click(
            within(block).getByRole("button", {
                name: "ลองเพิ่มห้องที่ไม่สำเร็จอีกครั้ง",
            }),
        );

        const retried = screen.getByRole("status");
        expect(within(retried).getByText("เพิ่มแล้ว 2 ห้อง: ม.3/1, ม.3/3")).toBeTruthy();
        expect(within(retried).getByText("กู้คืนแล้ว 1 ห้อง: ม.3/2")).toBeTruthy();
        expect(toast.success).toHaveBeenCalledWith(
            "สร้างห้องเรียนสำเร็จ 2 ห้อง กู้คืน 1 ห้อง",
        );
    });
});
