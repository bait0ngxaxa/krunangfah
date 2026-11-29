// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClassListEditor } from "@/components/school/classes";
import type { AcademicYearOption } from "@/components/school/classes";
import type { SchoolClassItem } from "@/types/school-setup.types";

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

const RESTORE_HINT = "ห้องนี้เคยลบไว้ จะกู้คืนพร้อมข้อมูลเทอมก่อน";

function archivedNames(names: string[]): void {
    mocks.getArchivedSchoolClassNames.mockResolvedValue({
        status: names.length > 0 ? "success" : "empty",
        data: names,
    });
}

async function renderEditor(classes: SchoolClassItem[] = []): Promise<void> {
    render(<ClassListEditor initialClasses={classes} academicYears={TERMS} />);
    await waitFor(() =>
        expect(mocks.getArchivedSchoolClassNames).toHaveBeenCalledTimes(1),
    );
}

function chips(listName: string): string[] {
    const list = screen.getByRole("list", { name: listName });
    return within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent ?? "");
}

async function fillBulk(grade: string, rooms: string): Promise<void> {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("ระดับชั้น"), grade);
    await user.type(screen.getByLabelText("จำนวนทับ"), rooms);
}

async function typeSingleName(name: string): Promise<void> {
    const user = userEvent.setup();
    const input = screen.getByLabelText("ชื่อห้อง");
    await user.clear(input);
    await user.type(input, name);
}

async function removeClass(name: string): Promise<void> {
    const user = userEvent.setup();
    const row = screen
        .getByLabelText(`จำนวนนักเรียน ${name}`)
        .closest(".min-h-10") as HTMLElement;
    await user.click(within(row).getByTitle("ลบห้อง"));
    await user.click(screen.getByRole("button", { name: "ยืนยันลบ" }));
}

beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    archivedNames([]);
});

describe("ClassListEditor bulk-add preview", () => {
    it("groups new, existing and archived names and counts only writes", async () => {
        archivedNames(["ม.3/4"]);
        await renderEditor([
            { id: "c32", name: "ม.3/2", expectedStudentCount: 28 },
        ]);

        await fillBulk("ม.3", "4");

        await waitFor(() =>
            expect(chips("เคยลบไว้ · จะกู้คืนพร้อมข้อมูลเทอมก่อน")).toEqual([
                "ม.3/4",
            ]),
        );
        expect(chips("ใหม่")).toEqual(["ม.3/1", "ม.3/3"]);
        expect(chips("มีอยู่แล้ว · ข้าม")).toEqual(["ม.3/2"]);
        expect(
            screen.getByText("จะบันทึกลงใน ปีการศึกษา 2569 เทอม 2"),
        ).toBeTruthy();
        const button = screen.getByRole("button", { name: "สร้าง 3 ห้อง" });
        expect((button as HTMLButtonElement).disabled).toBe(false);
    });

    it("disables creating when every name already exists", async () => {
        await renderEditor([
            { id: "c11", name: "ม.1/1", expectedStudentCount: 30 },
        ]);

        await fillBulk("ม.1", "1");

        const button = screen.getByRole("button", { name: "สร้าง 0 ห้อง" });
        expect((button as HTMLButtonElement).disabled).toBe(true);
    });

    it("falls back to new/existing with a note when the archive check fails", async () => {
        mocks.getArchivedSchoolClassNames.mockResolvedValue({
            status: "transient_error",
            requestId: "req-synthetic",
        });
        await renderEditor([
            { id: "c32", name: "ม.3/2", expectedStudentCount: 28 },
        ]);

        await fillBulk("ม.3", "2");

        await waitFor(() =>
            expect(
                screen.getByText("ตรวจห้องในคลังไม่ได้ ห้องที่เคยลบอาจถูกกู้คืน"),
            ).toBeTruthy(),
        );
        expect(chips("ใหม่")).toEqual(["ม.3/1"]);
        expect(chips("มีอยู่แล้ว · ข้าม")).toEqual(["ม.3/2"]);
        expect(
            screen.queryByRole("list", {
                name: "เคยลบไว้ · จะกู้คืนพร้อมข้อมูลเทอมก่อน",
            }),
        ).toBeNull();
        // Adding is still allowed.
        expect(
            (screen.getByRole("button", { name: "สร้าง 1 ห้อง" }) as HTMLButtonElement)
                .disabled,
        ).toBe(false);
    });
});

describe("ClassListEditor while the archive check is loading", () => {
    it("says it is still checking in the bulk preview and the single hint", async () => {
        // Never resolves: the editor stays in its loading window.
        mocks.getArchivedSchoolClassNames.mockReturnValue(new Promise(() => {}));
        await renderEditor();

        await fillBulk("ม.3", "2");
        expect(chips("ใหม่")).toEqual(["ม.3/1", "ม.3/2"]);
        const bulkCard = screen
            .getByText("เพิ่มแบบทีเดียวหลายห้อง")
            .closest(".rounded-2xl") as HTMLElement;
        expect(within(bulkCard).getByText("กำลังตรวจห้องในคลัง…")).toBeTruthy();
        // Adding is not blocked while checking.
        expect(
            (screen.getByRole("button", { name: "สร้าง 2 ห้อง" }) as HTMLButtonElement)
                .disabled,
        ).toBe(false);

        await typeSingleName("ม.4/1");
        const singleCard = screen
            .getByText("เพิ่มแบบกำหนดเอง")
            .closest(".rounded-2xl") as HTMLElement;
        expect(within(singleCard).getByText("กำลังตรวจห้องในคลัง…")).toBeTruthy();
        expect(
            (screen.getByRole("button", { name: "เพิ่ม" }) as HTMLButtonElement)
                .disabled,
        ).toBe(false);
    });
});

describe("ClassListEditor bulk room count", () => {
    it.each(["25", "2.5", "0"])(
        "shows the range message instead of a preview for %s",
        async (rooms) => {
            await renderEditor();
            const user = userEvent.setup();
            await user.type(screen.getByLabelText("ระดับชั้น"), "ม.3");

            fireEvent.change(screen.getByLabelText("จำนวนทับ"), {
                target: { value: rooms },
            });

            expect(screen.getByText("จำนวนทับต้องเป็น 1–20")).toBeTruthy();
            expect(screen.queryByRole("list", { name: "ใหม่" })).toBeNull();
            expect(screen.queryByText(/จะบันทึกลงใน/)).toBeNull();
            const button = screen.getByRole("button", { name: "สร้างห้อง" });
            expect((button as HTMLButtonElement).disabled).toBe(true);
            expect(mocks.addSchoolClass).not.toHaveBeenCalled();
        },
    );
});

describe("ClassListEditor single-add hints", () => {
    it("blocks an existing name, warns on an archived one and says nothing for a new one", async () => {
        archivedNames(["ม.2/9"]);
        await renderEditor([
            { id: "c11", name: "ม.1/1", expectedStudentCount: 30 },
        ]);
        const addButton = () =>
            screen.getByRole("button", { name: "เพิ่ม" }) as HTMLButtonElement;

        // "ม1/1" normalizes to the existing "ม.1/1".
        await typeSingleName("ม1/1");
        expect(screen.getByText("มีห้องนี้อยู่แล้ว")).toBeTruthy();
        expect(addButton().disabled).toBe(true);

        await typeSingleName("ม.2/9");
        await waitFor(() => expect(screen.getByText(RESTORE_HINT)).toBeTruthy());
        expect(addButton().disabled).toBe(false);

        await typeSingleName("ม.2/1");
        expect(screen.queryByText("มีห้องนี้อยู่แล้ว")).toBeNull();
        expect(screen.queryByText(RESTORE_HINT)).toBeNull();
        expect(addButton().disabled).toBe(false);
    });
});

describe("ClassListEditor local archived set", () => {
    it("forgets a name once it is restored", async () => {
        archivedNames(["ม.2/9"]);
        mocks.addSchoolClass.mockResolvedValue({
            success: true,
            message: "เพิ่มห้องเรียนสำเร็จ",
            data: { id: "c29", name: "ม.2/9", expectedStudentCount: 30 },
        });
        mocks.removeSchoolClass.mockResolvedValue({
            success: true,
            message: 'ลบห้อง "ม.2/9" สำเร็จ',
            outcome: "deleted",
        });
        await renderEditor();
        const user = userEvent.setup();

        await typeSingleName("ม.2/9");
        await waitFor(() => expect(screen.getByText(RESTORE_HINT)).toBeTruthy());
        await user.type(screen.getByLabelText("จำนวนนักเรียน *"), "30");
        await user.click(screen.getByRole("button", { name: "เพิ่ม" }));
        await removeClass("ม.2/9");

        await typeSingleName("ม.2/9");
        expect(screen.queryByText(RESTORE_HINT)).toBeNull();
    });

    it("remembers a name the server archived on remove", async () => {
        mocks.removeSchoolClass.mockResolvedValue({
            success: true,
            message: 'เก็บห้อง "ม.1/1" เข้าคลังแล้ว ข้อมูลเทอมก่อนหน้ายังอยู่ครบ',
            outcome: "archived",
        });
        await renderEditor([
            { id: "c11", name: "ม.1/1", expectedStudentCount: 30 },
        ]);

        await removeClass("ม.1/1");
        await typeSingleName("ม.1/1");

        expect(screen.getByText(RESTORE_HINT)).toBeTruthy();
    });
});
