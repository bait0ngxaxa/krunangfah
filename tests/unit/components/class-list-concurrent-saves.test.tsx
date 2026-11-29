// @vitest-environment jsdom

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClassListEditor } from "@/components/school/classes";
import type {
    ClassActionResponse,
    SchoolClassItem,
} from "@/types/school-setup.types";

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

const INITIAL: SchoolClassItem[] = [
    { id: "row-a", name: "ม.1/1", expectedStudentCount: 33 },
    { id: "row-b", name: "ม.1/2", expectedStudentCount: 25 },
];

type Resolver = (response: ClassActionResponse) => void;

/** Holds each in-flight request open until the test resolves it by key. */
function holdRequests(mock: ReturnType<typeof vi.fn>) {
    const pending = new Map<string, Resolver>();
    mock.mockImplementation(
        (key: string) =>
            new Promise<ClassActionResponse>((resolve) => {
                pending.set(key, resolve);
            }),
    );
    return pending;
}

function countSaved(id: string, name: string, count: number): ClassActionResponse {
    return {
        success: true,
        message: "อัปเดตสำเร็จ",
        data: { id, name, expectedStudentCount: count },
    };
}

function countInput(name: string): HTMLInputElement {
    return screen.getByLabelText(`จำนวนนักเรียน ${name}`) as HTMLInputElement;
}

async function editCount(name: string, value: string): Promise<void> {
    const user = userEvent.setup();
    await user.clear(countInput(name));
    await user.type(countInput(name), value);
    await user.tab();
}

function lastUpdate(onUpdate: ReturnType<typeof vi.fn>): SchoolClassItem[] {
    return onUpdate.mock.calls.at(-1)?.[0] as SchoolClassItem[];
}

function renderEditor() {
    const onUpdate = vi.fn();
    render(<ClassListEditor initialClasses={INITIAL} onUpdate={onUpdate} />);
    return { onUpdate };
}

beforeEach(() => {
    vi.clearAllMocks();
    mocks.getArchivedSchoolClassNames.mockResolvedValue({
        status: "empty",
        data: [],
    });
    Element.prototype.scrollIntoView = vi.fn();
});

describe("ClassListEditor concurrent count saves", () => {
    it.each([
        ["A then B", ["row-a", "row-b"]],
        ["B then A", ["row-b", "row-a"]],
    ])("keeps both counts when resolved %s", async (_label, order) => {
        const pending = holdRequests(mocks.updateSchoolClassStudentCount);
        const { onUpdate } = renderEditor();

        await editCount("ม.1/1", "35");
        await editCount("ม.1/2", "28");
        expect(pending.size).toBe(2);

        const responses: Record<string, ClassActionResponse> = {
            "row-a": countSaved("row-a", "ม.1/1", 35),
            "row-b": countSaved("row-b", "ม.1/2", 28),
        };
        for (const id of order) {
            await act(async () => pending.get(id)?.(responses[id]));
        }

        expect(countInput("ม.1/1").value).toBe("35");
        expect(countInput("ม.1/2").value).toBe("28");
        expect(screen.getByText("2 ห้อง / 63 คน", { selector: "span" })).toBeTruthy();
        expect(lastUpdate(onUpdate)).toEqual([
            { id: "row-a", name: "ม.1/1", expectedStudentCount: 35 },
            { id: "row-b", name: "ม.1/2", expectedStudentCount: 28 },
        ]);

        // The row's saved value is 35 now, so 33 is a real change to send.
        mocks.updateSchoolClassStudentCount.mockResolvedValue(
            countSaved("row-a", "ม.1/1", 33),
        );
        await editCount("ม.1/1", "33");
        expect(mocks.updateSchoolClassStudentCount).toHaveBeenLastCalledWith(
            "row-a",
            33,
            undefined,
        );
    });

    it.each([
        ["bulk add first", "bulk-first"],
        ["count edit first", "count-first"],
    ])(
        "keeps the edited count and the new class when they resolve with %s",
        async (_label, firstToResolve) => {
            const countPending = holdRequests(mocks.updateSchoolClassStudentCount);
            const addPending = holdRequests(mocks.addSchoolClass);
            const { onUpdate } = renderEditor();
            const user = userEvent.setup();

            await editCount("ม.1/1", "35");
            await user.type(screen.getByLabelText("ระดับชั้น"), "ม.2");
            await user.type(screen.getByLabelText("จำนวนทับ"), "1");
            await user.type(screen.getByLabelText("นร./ห้อง *"), "30");
            await user.click(screen.getByRole("button", { name: "สร้าง 1 ห้อง" }));

            const resolveCount = () =>
                countPending.get("row-a")?.(countSaved("row-a", "ม.1/1", 35));
            const resolveAdd = () =>
                addPending.get("ม.2/1")?.({
                    success: true,
                    message: "เพิ่มห้องเรียนสำเร็จ",
                    data: { id: "row-c", name: "ม.2/1", expectedStudentCount: 30 },
                });
            const steps =
                firstToResolve === "bulk-first"
                    ? [resolveAdd, resolveCount]
                    : [resolveCount, resolveAdd];
            for (const step of steps) {
                await act(async () => step());
            }

            expect(countInput("ม.1/1").value).toBe("35");
            expect(countInput("ม.2/1").value).toBe("30");
            expect(screen.getByText("3 ห้อง / 90 คน", { selector: "span" })).toBeTruthy();
            expect(lastUpdate(onUpdate)).toEqual([
                { id: "row-a", name: "ม.1/1", expectedStudentCount: 35 },
                { id: "row-b", name: "ม.1/2", expectedStudentCount: 25 },
                { id: "row-c", name: "ม.2/1", expectedStudentCount: 30 },
            ]);
        },
    );
});
