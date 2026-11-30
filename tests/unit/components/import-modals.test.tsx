import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ImportErrorModal } from "@/components/student/import/ImportErrorModal";
import { ImportResultDialog } from "@/components/student/import/ImportResultDialog";
import { FilteredStudentsWarning } from "@/components/student/import/ImportPreview/components/FilteredStudentsWarning";
import type { PreviewStudent } from "@/components/student/import/ImportPreview/types";
import type { ImportCompletionContext } from "@/components/student/import/completion";
import { MAX_IMPORT_ROW_COUNT } from "@/lib/constants/import";

function createPreviewStudent(
    overrides: Partial<PreviewStudent> = {},
): PreviewStudent {
    return {
        studentId: "S001",
        nationalId: "1234567890123",
        firstName: "สมชาย",
        lastName: "ใจดี",
        gender: "MALE",
        age: 13,
        class: "ม.1/1",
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
        totalScore: 0,
        riskLevel: "blue",
        _originalIndex: 0,
        ...overrides,
    };
}

const completionContext: ImportCompletionContext = {
    academicYearId: "cm123456789012345678901234",
    academicYearLabel: "2569 เทอม 1",
    assessmentRound: 1,
    classNames: ["ม.1/1"],
};

const completionActions = {
    onClose: () => undefined,
    onViewStudents: () => undefined,
    onImportMore: () => undefined,
    onGoHome: () => undefined,
};

describe("student import modals", () => {
    it("renders a completion state for a successful import", () => {
        const html = renderToStaticMarkup(
            <ImportResultDialog
                result={{
                    success: true,
                    status: "success",
                    message: "นำเข้าสำเร็จทั้งหมด 1 คน",
                    imported: 1,
                    importedStudents: [
                        {
                            studentId: "S001",
                            fullName: "สมชาย ใจดี",
                            class: "ม.1/1",
                        },
                    ],
                }}
                context={completionContext}
                {...completionActions}
            />,
        );

        expect(html).toContain("นำเข้าข้อมูลสำเร็จ");
        expect(html).toContain("ดูรายชื่อนักเรียนที่นำเข้า");
        expect(html).toContain("นำเข้าไฟล์เพิ่มเติม");
        expect(html).toContain("กลับหน้าหลัก");
        expect(html).toContain("2569 เทอม 1");
        expect(html).toContain("ครั้งที่ 1");
        expect(html).not.toContain("รับทราบ");
    });

    it("keeps the same choices for a partial import", () => {
        const html = renderToStaticMarkup(
            <ImportResultDialog
                result={{
                    success: true,
                    status: "partial",
                    message: "นำเข้าสำเร็จ 1 คน, ไม่สามารถนำเข้าได้ 1 คน",
                    imported: 1,
                    importedStudents: [
                        {
                            studentId: "S001",
                            fullName: "สมชาย ใจดี",
                            class: "ม.1/1",
                        },
                    ],
                    failedStudents: [
                        {
                            studentId: "S002",
                            fullName: "สุดา ใจดี",
                            class: "ม.1/1",
                            reason: "มีข้อมูลการประเมินครั้งที่ 1 อยู่แล้ว",
                        },
                    ],
                }}
                context={completionContext}
                {...completionActions}
            />,
        );

        expect(html).toContain("นำเข้าข้อมูลสำเร็จบางส่วน");
        expect(html).toContain("รายการที่นำเข้าไม่ผ่าน");
        expect(html).toContain("ดูรายชื่อนักเรียนที่นำเข้า");
        expect(html).toContain("นำเข้าไฟล์เพิ่มเติม");
        expect(html).toContain("กลับหน้าหลัก");
    });

    it("renders import errors as an alertdialog modal", () => {
        const html = renderToStaticMarkup(
            <ImportErrorModal
                error="กรุณาอัพโหลดไฟล์ Excel (.xlsx) เท่านั้น"
                title="อัปโหลดไฟล์ไม่สำเร็จ"
                description="กรุณาตรวจสอบรายละเอียดด้านล่างแล้วลองอีกครั้ง"
                onClose={() => undefined}
            />,
        );

        expect(html).toContain('role="alertdialog"');
        expect(html).toContain('aria-modal="true"');
        expect(html).toContain('tabindex="-1"');
        expect(html).toContain("fixed inset-0");
        expect(html).toContain("z-50");
        expect(html).not.toContain("z-[9999]");
        expect(html).not.toContain("import-error-title");
        expect(html).not.toContain("import-error-message");
        expect(html).toContain("อัปโหลดไฟล์ไม่สำเร็จ");
        expect(html).toContain("กรุณาอัพโหลดไฟล์ Excel (.xlsx) เท่านั้น");
    });

    it("does not open an error dialog with zero diagnostics", () => {
        expect(renderToStaticMarkup(
            <ImportErrorModal error="" title="นำเข้า" description="" onClose={() => undefined} />,
        )).toBe("");
    });

    it.each([12, 18, 100, MAX_IMPORT_ROW_COUNT])("shows all %i import errors in original order", (count) => {
        const errors = Array.from(
            { length: count },
            (_, index) => `แถวที่ ${index + 1}: กรุณาตรวจสอบข้อมูลนักเรียน`,
        );
        const html = renderToStaticMarkup(
            <ImportErrorModal
                error={`นำเข้านักเรียนไม่สำเร็จ\n\n${errors.join("\n")}`}
                title="นำเข้านักเรียนไม่สำเร็จ"
                description="กรุณาตรวจสอบรายละเอียดด้านล่างแล้วลองอีกครั้ง"
                onClose={() => undefined}
            />,
        );

        expect(html).toContain("นำเข้านักเรียนไม่สำเร็จ");
        expect(html).toContain("พบรายละเอียดที่ต้องแก้ไข");
        expect(html).toContain(`${count} รายการ`);
        expect(html.match(/แถวที่ \d+: กรุณาตรวจสอบข้อมูลนักเรียน/g)).toEqual(errors);
        expect(html).toContain("รับทราบ");
    });

    it("counts parser messages without treating the first row as a summary", () => {
        const html = renderToStaticMarkup(
            <ImportErrorModal error={"แถว 2: ไม่มีชื่อ\nแถว 3: ไม่มีห้อง"} title="นำเข้า" description="" onClose={() => undefined} />,
        );
        expect(html).toContain("2 รายการ");
        expect(html).toContain("แถว 2: ไม่มีชื่อ");
        expect(html).toContain("แถว 3: ไม่มีห้อง");
    });

    it("renders missing class warnings as an alertdialog modal", () => {
        const html = renderToStaticMarkup(
            <FilteredStudentsWarning
                students={[
                    createPreviewStudent({
                        class: "ม.9/9",
                        _originalIndex: 1,
                    }),
                ]}
                advisoryClass={null}
                validClassNames={["ม.1/1"]}
                isClassScoped={false}
            />,
        );

        expect(html).toContain('role="alertdialog"');
        expect(html).toContain("fixed inset-0");
        expect(html).toContain("พบห้องเรียนที่ยังไม่ได้สร้างในระบบ");
        expect(html).toContain(
            "ห้องเรียนของนักเรียนต่อไปนี้ยังไม่ถูกสร้างในระบบ",
        );
        expect(html).not.toContain("mt-4 p-4 bg-amber-50");
    });

    it("renders class_teacher out-of-scope warnings as an alertdialog modal", () => {
        const html = renderToStaticMarkup(
            <FilteredStudentsWarning
                students={[
                    createPreviewStudent({
                        class: "ม.1/2",
                        _originalIndex: 2,
                    }),
                ]}
                advisoryClass="ม.1/1"
                validClassNames={["ม.1/1", "ม.1/2"]}
                isClassScoped
            />,
        );

        expect(html).toContain('role="alertdialog"');
        expect(html).toContain("fixed inset-0");
        expect(html).toContain("พบนักเรียนที่ไม่ตรงกับห้องที่คุณดูแล");
        expect(html).toContain("นักเรียนต่อไปนี้จะไม่ถูกนำเข้า");
        expect(html).toContain("ม.1/1");
    });

    it("combines missing class and out-of-scope warnings in one modal", () => {
        const html = renderToStaticMarkup(
            <FilteredStudentsWarning
                students={[
                    createPreviewStudent({
                        class: "ม.9/9",
                        _originalIndex: 1,
                    }),
                    createPreviewStudent({
                        class: "ม.1/2",
                        _originalIndex: 2,
                    }),
                ]}
                advisoryClass="ม.1/1"
                validClassNames={["ม.1/1", "ม.1/2"]}
                isClassScoped
            />,
        );

        expect(html).toContain('role="alertdialog"');
        expect(html).toContain("พบนักเรียนที่ยังไม่พร้อมนำเข้า (2 คน)");
        expect(html).toContain(
            "ห้องเรียนของนักเรียนต่อไปนี้ยังไม่ถูกสร้างในระบบ",
        );
        expect(html).toContain("นักเรียนต่อไปนี้จะไม่ถูกนำเข้า");
        expect(html).toContain("ม.9/9");
        expect(html).toContain("ม.1/2");
    });
});
