/** @vitest-environment jsdom */

import {
    act,
    cleanup,
    fireEvent,
    render,
    renderHook,
    screen,
    waitFor,
    within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import type { ParsedStudent } from "@/lib/utils/excel-parser";

const mocks = vi.hoisted(() => ({
    getCurrentAcademicYearTerms: vi.fn(),
    getCurrentTeacherProfile: vi.fn(),
    getSchoolClasses: vi.fn(),
    getIncompleteActivityWarning: vi.fn(),
    hasRound1Data: vi.fn(),
    importStudents: vi.fn(),
    routerRefresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
    useRouter: () => ({ refresh: mocks.routerRefresh }),
}));
vi.mock("@/lib/actions/academic-year.actions", () => ({
    getCurrentAcademicYearTerms: mocks.getCurrentAcademicYearTerms,
}));
vi.mock("@/lib/actions/teacher.actions", () => ({
    getCurrentTeacherProfile: mocks.getCurrentTeacherProfile,
}));
vi.mock("@/lib/actions/school-setup.actions", () => ({
    getSchoolClasses: mocks.getSchoolClasses,
}));
vi.mock("@/lib/actions/student/main", () => ({
    getIncompleteActivityWarning: mocks.getIncompleteActivityWarning,
    hasRound1Data: mocks.hasRound1Data,
}));
vi.mock("@/lib/actions/student/mutations", () => ({
    importStudents: mocks.importStudents,
}));

const { ImportPreview } = await import(
    "@/components/student/import/ImportPreview/ImportPreview"
);
const { useImportPreview } = await import(
    "@/components/student/import/ImportPreview/useImportPreview"
);

function createStudent(
    studentId: string,
    className: string,
): ParsedStudent {
    return {
        studentId,
        nationalId: "1234567890123",
        firstName: "สมชาย",
        lastName: "ใจดี",
        gender: "MALE",
        age: 13,
        class: className,
        scores: {
            q1: 0,
            q2: 0,
            q3: 0,
            q4: 0,
            q5: 0,
            q6: 0,
            q7: 0,
            q8: 0,
            q9: 0,
            q9a: false,
            q9b: false,
        },
    };
}

const students = [
    createStudent("S001", "ม.1/1"),
    createStudent("S002", "ม.1/2"),
];

describe("ImportPreview import context", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getCurrentAcademicYearTerms.mockResolvedValue({
            status: "success",
            data: [{ id: "year-1", year: 2569, semester: 1, isCurrent: true }],
        });
        mocks.getCurrentTeacherProfile.mockResolvedValue({
            status: "success",
            data: {
                advisoryClass: "ทุกห้อง",
                user: { role: "school_admin" },
            },
        });
        mocks.getSchoolClasses.mockResolvedValue({
            status: "success",
            data: [
                { id: "class-1", name: "ม.1/1", expectedStudentCount: 30 },
                { id: "class-2", name: "ม.1/2", expectedStudentCount: 30 },
            ],
        });
        mocks.hasRound1Data.mockResolvedValue({
            status: "success",
            data: false,
        });
        mocks.getIncompleteActivityWarning.mockResolvedValue({
            status: "success",
            data: {
                hasIncomplete: false,
                studentCount: 0,
                activityCount: 0,
                previousRound: 1,
            },
        });
    });

    afterEach(() => {
        cleanup();
    });

    it.each([
        ["missing classroom", ["ม.9/9"]],
        ["outside advisory classroom", ["ม.1/2"]],
        ["both classroom warnings", ["ม.9/9", "ม.1/2"]],
    ] as const)("reviews parser errors before %s after context loads", async (_case, excludedClasses) => {
        const user = userEvent.setup();
        const classes = Promise.withResolvers<{
            status: "success";
            data: { id: string; name: string; expectedStudentCount: number }[];
        }>();
        mocks.getSchoolClasses.mockReturnValue(classes.promise);
        mocks.getCurrentTeacherProfile.mockResolvedValue({
            status: "success",
            data: { advisoryClass: "ม.1/1", user: { role: "class_teacher" } },
        });
        const valid = createStudent("VALID", "ม.1/1");
        const excluded = excludedClasses.map((name, index) => ({
            ...createStudent(`EXCLUDED-${index}`, name),
            firstName: `นักเรียนลำดับ ${index + 1}`,
        }));
        const onCancel = vi.fn();
        const onSuccess = vi.fn();
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "auto";
        const view = render(<ImportPreview
            data={[valid, ...excluded]}
            parseErrors={["แถว 3: อายุไม่ถูกต้อง", "แถว 5: ไม่มีข้อมูลห้อง"]}
            onCancel={onCancel}
            onSuccess={onSuccess}
            canViewNationalId={false}
        />);

        try {
            const parser = screen.getByRole("alertdialog");
            const closeParser = within(parser).getByRole("button", { name: /ปิดหน้าต่าง/ });
            await waitFor(() => expect(document.activeElement).toBe(closeParser));
            expect(document.body.style.overflow).toBe("hidden");
            expect(within(parser).getByText("แถว 5: ไม่มีข้อมูลห้อง")).toBeTruthy();
            const submit = screen.getByRole<HTMLButtonElement>("button", { name: /ตรวจสอบและนำเข้า/ });
            expect(submit.disabled).toBe(true);

            await act(async () => classes.resolve({
                status: "success",
                data: [
                    { id: "class-1", name: "ม.1/1", expectedStudentCount: 30 },
                    { id: "class-2", name: "ม.1/2", expectedStudentCount: 30 },
                ],
            }));
            await waitFor(() => expect(screen.queryByText("EXCLUDED-0")).toBeNull());

            expect(screen.getAllByRole("alertdialog")).toEqual([parser]);
            expect(document.activeElement).toBe(closeParser);
            await user.tab({ shift: true });
            expect(document.activeElement).toBe(within(parser).getByRole("button", { name: "รับทราบ" }));
            await user.tab();
            expect(document.activeElement).toBe(closeParser);
            await user.keyboard("{Escape}");

            const warning = screen.getByRole("alertdialog");
            expect(warning).not.toBe(parser);
            expect(parser.isConnected).toBe(false);
            expect(document.body.style.overflow).toBe("hidden");
            const closeWarning = within(warning).getByRole("button", { name: /ปิดหน้าต่าง/ });
            await waitFor(() => expect(document.activeElement).toBe(closeWarning));
            excluded.forEach((student) => {
                expect(within(warning).getByText(`${student.firstName} ใจดี - ห้อง ${student.class}`)).toBeTruthy();
            });
            await user.tab({ shift: true });
            expect(document.activeElement).toBe(within(warning).getByRole("button", { name: "รับทราบ" }));
            await user.tab();
            expect(document.activeElement).toBe(closeWarning);
            await user.keyboard("{Escape}");

            expect(screen.queryByRole("alertdialog")).toBeNull();
            expect(document.body.style.overflow).toBe("auto");
            expect(document.activeElement).toBe(screen.getByRole("button", { name: "ยกเลิก" }));
            expect(screen.getByText("VALID")).toBeTruthy();
            expect(submit.disabled).toBe(false);
            expect(onCancel).not.toHaveBeenCalled();
            expect(onSuccess).not.toHaveBeenCalled();
            expect(mocks.importStudents).not.toHaveBeenCalled();
        } finally {
            view.unmount();
            document.body.style.overflow = previousOverflow;
        }
    });

    it("releases the body and restores the opener when the preview unmounts with diagnostics open", async () => {
        const onCancel = vi.fn();
        const opener = document.createElement("button");
        document.body.append(opener);
        opener.focus();
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "scroll";
        const view = render(<ImportPreview
            data={[students[0]]}
            parseErrors={["แถว 3: อายุไม่ถูกต้อง"]}
            onCancel={onCancel}
            onSuccess={vi.fn()}
            canViewNationalId={false}
        />);

        try {
            const dialog = screen.getByRole("alertdialog");
            expect(dialog.contains(document.activeElement)).toBe(true);
            expect(document.body.style.overflow).toBe("hidden");
            view.unmount();
            expect(dialog.isConnected).toBe(false);
            expect(document.body.style.overflow).toBe("scroll");
            expect(document.activeElement).toBe(opener);
            await userEvent.keyboard("{Escape}");
            expect(onCancel).not.toHaveBeenCalled();
            expect(mocks.importStudents).not.toHaveBeenCalled();
        } finally {
            view.unmount();
            opener.remove();
            document.body.style.overflow = previousOverflow;
        }
    });

    it("shows missing identifier status only to authorized preview viewers", async () => {
        const data = [students[0], { ...students[1], nationalId: null }];
        const props = { data, onCancel: vi.fn(), onSuccess: vi.fn() };
        const { rerender } = render(<ImportPreview {...props} canViewNationalId={false} />);

        expect(await screen.findByText("S002")).toBeTruthy();
        expect(screen.queryByText("ยังไม่มีเลขประจำตัว")).toBeNull();
        expect(screen.queryByText("1234567890123")).toBeNull();

        rerender(<ImportPreview {...props} canViewNationalId />);

        expect(screen.getByText("ยังไม่มีเลขประจำตัว")).toBeTruthy();
        expect(screen.getByText("1234567890123")).toBeTruthy();
    });

    it("shows every affected row in confirmation and removes deleted rows from the warning", async () => {
        const affected = [
            ...Array.from({ length: 5 }, () => createStudent("DUP", "ม.1/1")),
            createStudent("LAST", "ม.1/1"),
        ];
        const other = createStudent("NONZERO", "ม.1/1");
        render(<ImportPreview
            data={[...affected, { ...other, scores: { ...other.scores, q1: 1 } }]}
            onCancel={vi.fn()}
            onSuccess={vi.fn()}
            canViewNationalId={false}
        />);

        const save = await screen.findByRole("button", { name: /ตรวจสอบและนำเข้า/ });
        await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(save);
        const dialog = within(screen.getByRole("alertdialog"));
        expect(dialog.getAllByText("DUP - สมชาย ใจดี (ม.1/1)")).toHaveLength(5);
        expect(dialog.getByText("LAST - สมชาย ใจดี (ม.1/1)")).toBeTruthy();
        expect(dialog.queryByText(/NONZERO/)).toBeNull();
        expect(dialog.getByText(/พบนักเรียน 6 คนที่คะแนน/)).toBeTruthy();
        expect(dialog.getByText("คะแนนข้อ 1–9 เป็น 0 (6 คน)")).toBeTruthy();
        fireEvent.click(dialog.getByRole("button", { name: "กลับไปแก้ไข" }));

        const row = screen.getByText("LAST").closest("tr");
        if (!row) throw new Error("Student row missing");
        fireEvent.click(within(row).getByRole("button", { name: /ลบ/ }));
        fireEvent.click(screen.getByRole("button", { name: "ยืนยันลบ" }));
        fireEvent.click(save);
        const updated = within(screen.getByRole("alertdialog"));
        expect(updated.getByText(/พบนักเรียน 5 คนที่คะแนน/)).toBeTruthy();
        expect(updated.getByText("คะแนนข้อ 1–9 เป็น 0 (5 คน)")).toBeTruthy();
        expect(updated.getAllByText("DUP - สมชาย ใจดี (ม.1/1)")).toHaveLength(5);
        expect(updated.queryByText(/LAST/)).toBeNull();
        expect(updated.getByRole("button", { name: "ยืนยันนำเข้าข้อมูล" })).toBeTruthy();
    });

    it("uses a class teacher profile to scope the preview to the advisory class", async () => {
        mocks.getCurrentTeacherProfile.mockResolvedValue({
            status: "success",
            data: {
                advisoryClass: "ม.1/2",
                user: { role: "class_teacher" },
            },
        });

        const { result } = renderHook(() =>
            useImportPreview({
                data: students,
                onSuccess: vi.fn(),
            }),
        );

        await waitFor(() => {
            expect(result.current.isImportContextLoaded).toBe(true);
        });
        expect(result.current.hasImportContextError).toBe(false);
        expect(
            result.current.previewData.map((student) => student.studentId),
        ).toEqual(["S002"]);
    });

    it("blocks import and preserves the request ID when profile loading fails", async () => {
        mocks.getCurrentTeacherProfile.mockResolvedValue({
            status: "transient_error",
            requestId: "profile-request-1",
            message: "ไม่สามารถโหลดข้อมูลได้ กรุณาลองใหม่อีกครั้ง",
        });

        const { result } = renderHook(() =>
            useImportPreview({
                data: students,
                onSuccess: vi.fn(),
            }),
        );

        await waitFor(() => {
            expect(result.current.isImportContextLoaded).toBe(true);
        });
        expect(result.current.hasImportContextError).toBe(true);
        expect(result.current.importContextQueryError).toEqual({
            requestId: "profile-request-1",
            message: "ไม่สามารถโหลดข้อมูลได้ กรุณาลองใหม่อีกครั้ง",
        });
        expect(result.current.teacherProfile).toBeNull();
        expect(result.current.previewData).toEqual([]);
    });

    it.each(["forbidden", "not_found"] as const)(
        "blocks import when the profile result is %s",
        async (status) => {
            mocks.getCurrentTeacherProfile.mockResolvedValue({ status });

            const { result } = renderHook(() =>
                useImportPreview({
                    data: students,
                    onSuccess: vi.fn(),
                }),
            );

            await waitFor(() => {
                expect(result.current.isImportContextLoaded).toBe(true);
            });
            expect(result.current.hasImportContextError).toBe(true);
            expect(result.current.teacherProfile).toBeNull();
        },
    );

    it("shows QueryErrorState, disables save, and hides a ready preview", async () => {
        mocks.getCurrentTeacherProfile.mockResolvedValue({
            status: "transient_error",
            requestId: "profile-request-2",
        });

        await act(async () => {
            render(
                <ImportPreview
                    data={students}
                    onCancel={vi.fn()}
                    onSuccess={vi.fn()}
                    canViewNationalId={false}
                />,
            );
        });

        expect(
            await screen.findByText("รหัสอ้างอิง: profile-request-2"),
        ).toBeTruthy();
        expect(
            screen.getByRole("button", { name: /ตรวจสอบและนำเข้า/ }),
        ).toHaveProperty("disabled", true);
        expect(screen.queryByText("S001")).toBeNull();
    });

    it("asks the user to verify the selected term and round if the import response is lost", async () => {
        mocks.importStudents.mockRejectedValueOnce(new TypeError("Connection lost"));
        const onSuccess = vi.fn();
        render(<ImportPreview data={students} onCancel={vi.fn()} onSuccess={onSuccess} canViewNationalId={false} />);

        const reviewButton = screen.getByRole("button", { name: /ตรวจสอบและนำเข้า/ });
        await waitFor(() => expect(reviewButton).toHaveProperty("disabled", false));
        expect(screen.getByRole("combobox", { name: "ปีการศึกษา" })).toHaveProperty("value", "year-1");
        expect(screen.getByRole("combobox", { name: "รอบการประเมิน" })).toHaveProperty("value", "1");
        fireEvent.click(reviewButton);
        fireEvent.click(await screen.findByRole("button", { name: "ยืนยันนำเข้าข้อมูล" }));

        const notice = await screen.findByRole("alertdialog", { name: "ยังยืนยันผลการนำเข้าไม่ได้" });
        expect(within(notice).getByText(/ปี\/เทอมและรอบประเมินที่เลือก/)).toBeTruthy();
        expect(onSuccess).not.toHaveBeenCalled();
        expect(mocks.importStudents).toHaveBeenCalledTimes(1);
    });

    it("keeps round 2 import enabled when round 1 activities are incomplete", async () => {
        mocks.hasRound1Data.mockResolvedValue({
            status: "success",
            data: true,
        });
        mocks.getIncompleteActivityWarning.mockResolvedValue({
            status: "success",
            data: {
                hasIncomplete: true,
                studentCount: 1,
                activityCount: 2,
                previousRound: 1,
            },
        });

        render(
            <ImportPreview
                data={students}
                onCancel={vi.fn()}
                onSuccess={vi.fn()}
                canViewNationalId={false}
            />,
        );

        const saveButton = await screen.findByRole("button", {
            name: /ตรวจสอบและนำเข้า/,
        });
        const roundSelect = screen.getAllByRole("combobox")[1];
        await waitFor(() =>
            expect(
                screen.getByRole("option", { name: "ครั้งที่ 2" }),
            ).toHaveProperty("disabled", false),
        );

        fireEvent.change(roundSelect, { target: { value: "2" } });

        await waitFor(() =>
            expect(mocks.getIncompleteActivityWarning).toHaveBeenCalledWith(
                "year-1",
                2,
                ["ม.1/1", "ม.1/2"],
            ),
        );
        await waitFor(() => expect(saveButton).toHaveProperty("disabled", false));

        fireEvent.click(saveButton);

        expect(
            await screen.findByText(
                "สามารถนำเข้าผลคัดกรองครั้งที่ 2 ได้ตามปกติ",
            ),
        ).toBeTruthy();
        expect(
            screen.getByRole("button", { name: "ยืนยันนำเข้าข้อมูล" }),
        ).toHaveProperty("disabled", false);
    });

    it("keeps round 2 import enabled when no incomplete activities are found", async () => {
        mocks.hasRound1Data.mockResolvedValue({
            status: "success",
            data: true,
        });

        render(
            <ImportPreview
                data={students}
                onCancel={vi.fn()}
                onSuccess={vi.fn()}
                canViewNationalId={false}
            />,
        );

        const saveButton = await screen.findByRole("button", {
            name: /ตรวจสอบและนำเข้า/,
        });
        const roundSelect = screen.getAllByRole("combobox")[1];
        await waitFor(() =>
            expect(
                screen.getByRole("option", { name: "ครั้งที่ 2" }),
            ).toHaveProperty("disabled", false),
        );

        fireEvent.change(roundSelect, { target: { value: "2" } });

        await waitFor(() => expect(saveButton).toHaveProperty("disabled", false));
        expect(mocks.getIncompleteActivityWarning).toHaveBeenCalled();
    });

    it("keeps round 2 import enabled when the incomplete activity lookup fails", async () => {
        mocks.hasRound1Data.mockResolvedValue({
            status: "success",
            data: true,
        });
        mocks.getIncompleteActivityWarning.mockResolvedValue({
            status: "transient_error",
            requestId: "activity-warning-request-1",
            message: "ไม่สามารถโหลดข้อมูลได้ กรุณาลองใหม่อีกครั้ง",
        });

        render(
            <ImportPreview
                data={students}
                onCancel={vi.fn()}
                onSuccess={vi.fn()}
                canViewNationalId={false}
            />,
        );

        const saveButton = await screen.findByRole("button", {
            name: /ตรวจสอบและนำเข้า/,
        });
        const roundSelect = screen.getAllByRole("combobox")[1];
        await waitFor(() =>
            expect(
                screen.getByRole("option", { name: "ครั้งที่ 2" }),
            ).toHaveProperty("disabled", false),
        );

        fireEvent.change(roundSelect, { target: { value: "2" } });

        expect(
            await screen.findByText(
                "ไม่สามารถตรวจสอบกิจกรรมค้างได้ในขณะนี้ แต่ยังสามารถนำเข้าผลคัดกรองครั้งที่ 2 ได้ตามปกติ",
            ),
        ).toBeTruthy();
        expect(saveButton).toHaveProperty("disabled", false);
        expect(
            screen.queryByText(/กรุณาเลือกครั้งที่ 1.*ครั้งที่ 2 อีกครั้ง/),
        ).toBeNull();
    });

    it("does not allow selecting round 2 when round 1 is missing", async () => {
        render(
            <ImportPreview
                data={students}
                onCancel={vi.fn()}
                onSuccess={vi.fn()}
                canViewNationalId={false}
            />,
        );

        await screen.findByRole("button", { name: /ตรวจสอบและนำเข้า/ });
        await waitFor(() =>
            expect(
                screen.getByRole("option", { name: /ครั้งที่ 2/ }),
            ).toHaveProperty("disabled", true),
        );
    });
});
