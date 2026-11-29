// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ClassGroupList } from "@/components/school/classes/components/ClassGroupList";
import type {
    ClassGroupListProps,
    StudentCountSaveResult,
} from "@/components/school/classes/types";
import type { SchoolClassItem } from "@/types/school-setup.types";

const classes: SchoolClassItem[] = [
    { id: "class-1", name: "ม.1/1", expectedStudentCount: 30 },
    { id: "class-2", name: "ม.1/2", expectedStudentCount: 25 },
    { id: "class-5", name: "ม.1/5", expectedStudentCount: null },
];

type SaveHandler = ClassGroupListProps["onStudentCountChange"];

function savesAsTyped() {
    return vi.fn<SaveHandler>(async (_id, _name, count) => ({
        ok: true,
        expectedStudentCount: count,
    }));
}

function renderList(onStudentCountChange = savesAsTyped(), readOnly = false) {
    render(
        <ClassGroupList
            classes={classes}
            readOnly={readOnly}
            onRemove={vi.fn()}
            onStudentCountChange={onStudentCountChange}
        />,
    );
    return { onStudentCountChange };
}

function countInput(name: string): HTMLInputElement {
    return screen.getByLabelText(`จำนวนนักเรียน ${name}`) as HTMLInputElement;
}

async function typeAndCommit(name: string, value: string): Promise<void> {
    const user = userEvent.setup();
    await user.clear(countInput(name));
    await user.type(countInput(name), value);
    await user.tab();
}

describe("ClassGroupList term-scoped counts", () => {
    it("labels a class absent from the term and leaves its input empty", () => {
        renderList();

        expect(screen.getByText("ไม่มีในเทอมนี้")).toBeTruthy();
        expect(countInput("ม.1/5").value).toBe("");
        expect(countInput("ม.1/1").value).toBe("30");
    });

    it("counts an absent class as zero in the totals", () => {
        renderList();

        // School total (header badge) and the ม.1 grade group both sum to 55.
        expect(screen.getByText("3 ห้อง / 55 คน", { selector: "span" }))
            .toBeTruthy();
        expect(screen.getByText(/3 ห้อง\s*\/\s*55 คน/, { selector: "p" }))
            .toBeTruthy();
    });

    it("saves a count for an absent class through the existing handler", async () => {
        const { onStudentCountChange } = renderList();

        await typeAndCommit("ม.1/5", "27");

        expect(onStudentCountChange).toHaveBeenCalledWith("class-5", "ม.1/5", 27);
    });

    it("shows the absent label instead of a count in read-only mode", () => {
        renderList(savesAsTyped(), true);

        expect(screen.getByText("ไม่มีในเทอมนี้")).toBeTruthy();
        expect(screen.getByText("30 คน")).toBeTruthy();
        expect(screen.queryByText("null คน")).toBeNull();
    });
});

describe("ClassGroupList per-row save state", () => {
    it("keeps the typed value after a failed save and offers retry or revert", async () => {
        const onSave = vi.fn<SaveHandler>(async () => ({
            ok: false,
            message: "ฐานข้อมูลไม่ตอบสนอง",
        }));
        renderList(onSave);
        const user = userEvent.setup();

        await typeAndCommit("ม.1/1", "40");

        expect(countInput("ม.1/1").value).toBe("40");
        expect(countInput("ม.1/1").getAttribute("aria-invalid")).toBe("true");
        expect(
            screen.getByText(
                "บันทึกไม่สำเร็จ: ฐานข้อมูลไม่ตอบสนอง · ในระบบยังเป็น 30 คน",
            ),
        ).toBeTruthy();

        await user.click(screen.getByRole("button", { name: "ลองอีกครั้ง" }));
        expect(onSave).toHaveBeenCalledTimes(2);
        expect(onSave).toHaveBeenLastCalledWith("class-1", "ม.1/1", 40);

        await user.click(screen.getByRole("button", { name: "คืนค่าเดิม" }));
        expect(countInput("ม.1/1").value).toBe("30");
        expect(screen.queryByText(/บันทึกไม่สำเร็จ/)).toBeNull();
    });

    it("names the absent state as the server value when saving an absent class fails", async () => {
        renderList(
            vi.fn<SaveHandler>(async () => ({ ok: false, message: "ล้มเหลว" })),
        );

        await typeAndCommit("ม.1/5", "20");

        expect(
            screen.getByText("บันทึกไม่สำเร็จ: ล้มเหลว · ในระบบยังเป็น ไม่มีในเทอมนี้"),
        ).toBeTruthy();
    });

    it.each(["0", "-1", "2.5", "201"])(
        "rejects %s inline without calling the handler",
        (value) => {
            const { onStudentCountChange } = renderList();
            const input = countInput("ม.1/1");

            fireEvent.change(input, { target: { value } });
            fireEvent.blur(input);

            expect(screen.getByText("ต้องเป็นจำนวนเต็ม 1–200")).toBeTruthy();
            expect(input.getAttribute("aria-invalid")).toBe("true");
            expect(input.value).toBe(value);
            expect(onStudentCountChange).not.toHaveBeenCalled();
        },
    );

    it("reverts a cleared present class and ignores a cleared absent class", async () => {
        const { onStudentCountChange } = renderList();
        const user = userEvent.setup();

        await user.clear(countInput("ม.1/1"));
        await user.tab();
        expect(countInput("ม.1/1").value).toBe("30");

        await user.click(countInput("ม.1/5"));
        await user.tab();
        expect(countInput("ม.1/5").value).toBe("");

        expect(onStudentCountChange).not.toHaveBeenCalled();
    });

    it("disables the input and shows saving while the request is in flight", async () => {
        let resolveSave: (result: StudentCountSaveResult) => void = () => {};
        const onSave = vi.fn<SaveHandler>(
            () =>
                new Promise((resolve) => {
                    resolveSave = resolve;
                }),
        );
        renderList(onSave);

        await typeAndCommit("ม.1/2", "26");

        expect(countInput("ม.1/2").disabled).toBe(true);
        expect(screen.getByText("กำลังบันทึก…")).toBeTruthy();

        await act(async () => {
            resolveSave({ ok: true, expectedStudentCount: 26 });
        });
        expect(countInput("ม.1/2").disabled).toBe(false);
        expect(screen.queryByText("กำลังบันทึก…")).toBeNull();
    });

    it("shows saved with the count the server returned", async () => {
        const onSave = vi.fn<SaveHandler>(async () => ({
            ok: true,
            expectedStudentCount: 44,
        }));
        renderList(onSave);

        await typeAndCommit("ม.1/1", "044");

        expect(onSave).toHaveBeenCalledWith("class-1", "ม.1/1", 44);
        expect(countInput("ม.1/1").value).toBe("44");
        expect(screen.getByText(/^บันทึกแล้ว \d{2}:\d{2} น\.$/)).toBeTruthy();
    });

    it("does not save a value equal to the saved count", async () => {
        const { onStudentCountChange } = renderList();

        await typeAndCommit("ม.1/1", "30");

        expect(onStudentCountChange).not.toHaveBeenCalled();
        expect(screen.queryByText(/บันทึกแล้ว/)).toBeNull();
    });
});
