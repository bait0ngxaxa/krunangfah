// @vitest-environment jsdom

import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClassListEditor } from "@/components/school/classes";
import type { AcademicYearOption } from "@/components/school/classes";
import type {
    ClassActionResponse,
    SchoolClassItem,
} from "@/types/school-setup.types";

const mocks = vi.hoisted(() => ({
    addSchoolClass: vi.fn(),
    removeSchoolClass: vi.fn(),
    updateSchoolClassStudentCount: vi.fn(),
    getSchoolClasses: vi.fn(),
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
    { id: "term-past", year: 2569, semester: 1, isCurrent: false },
];

function added(name: string, count: number): ClassActionResponse {
    return {
        success: true,
        message: "เพิ่มห้องเรียนสำเร็จ",
        data: { id: `id-${name}`, name, expectedStudentCount: count },
    };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
    let resolve: (value: T) => void = () => {};
    const promise = new Promise<T>((done) => {
        resolve = done;
    });
    return { promise, resolve };
}

function renderEditor(initialClasses: SchoolClassItem[] = []) {
    return render(
        <ClassListEditor initialClasses={initialClasses} academicYears={TERMS} />,
    );
}

function singleCard(): HTMLElement {
    return screen.getByText("เพิ่มแบบกำหนดเอง").closest(".rounded-2xl") as HTMLElement;
}

async function fillSingle(name: string, count: string): Promise<void> {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("ชื่อห้อง"), name);
    await user.type(screen.getByLabelText("จำนวนนักเรียน *"), count);
}

async function fillBulk(grade: string, rooms: string, count: string) {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("ระดับชั้น"), grade);
    await user.type(screen.getByLabelText("จำนวนทับ"), rooms);
    await user.type(screen.getByLabelText("นร./ห้อง *"), count);
}

beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
});

describe("ClassListEditor single add", () => {
    it("sends one request for a double click or a double Enter", async () => {
        const pending = deferred<ClassActionResponse>();
        mocks.addSchoolClass.mockReturnValue(pending.promise);
        renderEditor();
        const user = userEvent.setup();
        await fillSingle("ม.1/1", "30");

        await user.dblClick(screen.getByRole("button", { name: "เพิ่ม" }));
        await user.type(screen.getByLabelText("จำนวนนักเรียน *"), "{Enter}{Enter}");

        expect(mocks.addSchoolClass).toHaveBeenCalledTimes(1);
        expect(
            (screen.getByRole("button", { name: "กำลังเพิ่ม…" }) as HTMLButtonElement)
                .disabled,
        ).toBe(true);

        await act(async () => pending.resolve(added("ม.1/1", 30)));
        expect(screen.getByRole("button", { name: "เพิ่ม" })).toBeTruthy();
    });

    it("keeps the inputs and shows the error inside the single card on failure", async () => {
        mocks.addSchoolClass.mockResolvedValue({
            success: false,
            message: 'ห้อง "ม.1/1" มีอยู่แล้ว',
        });
        renderEditor();
        const user = userEvent.setup();
        await fillSingle("ม.1/1", "30");

        await user.click(screen.getByRole("button", { name: "เพิ่ม" }));

        expect(
            within(singleCard()).getByRole("alert").textContent,
        ).toBe('ห้อง "ม.1/1" มีอยู่แล้ว');
        expect((screen.getByLabelText("ชื่อห้อง") as HTMLInputElement).value).toBe(
            "ม.1/1",
        );
        expect(
            (screen.getByLabelText("จำนวนนักเรียน *") as HTMLInputElement).value,
        ).toBe("30");
    });

    it("opens a collapsed grade group when a class is added into it", async () => {
        mocks.addSchoolClass.mockResolvedValue(added("ม.2/2", 30));
        renderEditor([
            { id: "c1", name: "ม.1/1", expectedStudentCount: 30 },
            { id: "c2", name: "ม.2/1", expectedStudentCount: 30 },
            { id: "c3", name: "ม.3/1", expectedStudentCount: 30 },
            { id: "c4", name: "ม.4/1", expectedStudentCount: 30 },
        ]);
        const group = (grade: string) =>
            screen.getByText(grade, { selector: "p" }).closest("details") as HTMLDetailsElement;
        expect(group("ม.2").open).toBe(false);
        const user = userEvent.setup();
        await fillSingle("ม.2/2", "30");

        await user.click(screen.getByRole("button", { name: "เพิ่ม" }));

        expect(group("ม.2").open).toBe(true);
        expect(group("ม.1").open).toBe(false);
        expect(within(group("ม.2")).getByText("เพิ่งเพิ่ม")).toBeTruthy();
        expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({
            block: "nearest",
        });
    });
});

describe("ClassListEditor bulk add", () => {
    it("reports added, existing and failed names and retries only the failures", async () => {
        mocks.addSchoolClass.mockImplementation(
            async (name: string, count: number) =>
                name === "ม.3/5"
                    ? { success: false, message: "เกิดข้อผิดพลาดในการเพิ่มห้องเรียน" }
                    : added(name, count),
        );
        renderEditor([{ id: "c32", name: "ม.3/2", expectedStudentCount: 28 }]);
        const user = userEvent.setup();
        await fillBulk("ม.3", "5", "30");

        await user.click(screen.getByRole("button", { name: "สร้างห้อง" }));

        const calledNames = mocks.addSchoolClass.mock.calls.map(([name]) => name);
        expect(calledNames).toEqual(["ม.3/1", "ม.3/3", "ม.3/4", "ม.3/5"]);
        const block = screen.getByRole("status");
        expect(within(block).getByText("เพิ่มแล้ว 3 ห้อง: ม.3/1, ม.3/3, ม.3/4"))
            .toBeTruthy();
        expect(
            within(block).getByText(/มีอยู่แล้ว 1 ห้อง \(ไม่ได้แก้จำนวน\):\s*ม\.3\/2/),
        ).toBeTruthy();
        expect(within(block).getByText("ไม่สำเร็จ 1 ห้อง:")).toBeTruthy();
        expect(
            within(block).getByText("ม.3/5 — เกิดข้อผิดพลาดในการเพิ่มห้องเรียน"),
        ).toBeTruthy();
        expect((screen.getByLabelText("ระดับชั้น") as HTMLInputElement).value).toBe(
            "ม.3",
        );
        expect((screen.getByLabelText("จำนวนทับ") as HTMLInputElement).value).toBe("5");

        mocks.addSchoolClass.mockClear();
        mocks.addSchoolClass.mockImplementation(async (name: string, count: number) =>
            added(name, count),
        );
        await user.click(
            within(block).getByRole("button", {
                name: "ลองเพิ่มห้องที่ไม่สำเร็จอีกครั้ง",
            }),
        );

        expect(mocks.addSchoolClass).toHaveBeenCalledTimes(1);
        expect(mocks.addSchoolClass).toHaveBeenCalledWith("ม.3/5", 30, "term-current");
        expect(
            within(screen.getByRole("status")).getByText(
                "เพิ่มแล้ว 4 ห้อง: ม.3/1, ม.3/3, ม.3/4, ม.3/5",
            ),
        ).toBeTruthy();
        expect((screen.getByLabelText("ระดับชั้น") as HTMLInputElement).value).toBe("");
    });

    it("shows only the existing line when every name already exists", async () => {
        renderEditor([
            { id: "c11", name: "ม.1/1", expectedStudentCount: 30 },
            { id: "c12", name: "ม.1/2", expectedStudentCount: 30 },
        ]);
        const user = userEvent.setup();
        await fillBulk("ม.1", "2", "30");

        await user.click(screen.getByRole("button", { name: "สร้างห้อง" }));

        expect(mocks.addSchoolClass).not.toHaveBeenCalled();
        const block = screen.getByRole("status");
        expect(within(block).getByText(/มีอยู่แล้ว 2 ห้อง/)).toBeTruthy();
        expect(within(block).queryByText(/เพิ่มแล้ว/)).toBeNull();
        expect(within(block).queryByText(/ไม่สำเร็จ/)).toBeNull();
    });
});

describe("ClassListEditor term switch", () => {
    it("clears row states and the bulk result block", async () => {
        const termClasses: SchoolClassItem[] = [
            { id: "c11", name: "ม.1/1", expectedStudentCount: 30 },
        ];
        mocks.updateSchoolClassStudentCount.mockResolvedValue({
            success: false,
            message: "ฐานข้อมูลไม่ตอบสนอง",
        });
        mocks.getSchoolClasses.mockResolvedValue({
            status: "success",
            data: [{ id: "c11", name: "ม.1/1", expectedStudentCount: 29 }],
        });
        renderEditor(termClasses);
        const user = userEvent.setup();

        const input = screen.getByLabelText("จำนวนนักเรียน ม.1/1");
        await user.clear(input);
        await user.type(input, "35");
        await user.tab();
        await fillBulk("ม.1", "1", "30");
        await user.click(screen.getByRole("button", { name: "สร้างห้อง" }));
        expect(screen.getByText(/บันทึกไม่สำเร็จ/)).toBeTruthy();
        expect(screen.getByRole("status")).toBeTruthy();

        await user.selectOptions(screen.getByLabelText("จำนวนห้องสำหรับปี/เทอม"), "term-past");

        expect(mocks.getSchoolClasses).toHaveBeenCalledWith("term-past");
        expect(
            (screen.getByLabelText("จำนวนนักเรียน ม.1/1") as HTMLInputElement).value,
        ).toBe("29");
        expect(screen.queryByText(/บันทึกไม่สำเร็จ/)).toBeNull();
        expect(screen.queryByRole("status")).toBeNull();
    });
});
