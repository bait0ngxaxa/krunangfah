"use client";
import { useState, useRef } from "react";
import { parseExcelBuffer, type ParsedStudent } from "@/lib/utils/excel-parser";
import {
    MAX_IMPORT_FILE_SIZE_BYTES,
    MAX_IMPORT_ROW_COUNT,
} from "@/lib/constants/import";
import { PHQA_SCORE_OPTIONS } from "@/lib/constants/phq-score-labels";
import { Button, ButtonSpinner } from "@/components/ui/Button";
import { ImportErrorModal } from "@/components/student/import/ImportErrorModal";
import {
    CheckCircle2,
    Download,
    FileSpreadsheet,
    ListChecks,
    Upload,
} from "lucide-react";

const REQUIRED_COLUMNS = [
    "รหัสนักเรียน",
    "เลขบัตรประชาชน",
    "ชื่อ",
    "นามสกุล",
    "เพศกำเนิด",
    "อายุ (ปี)",
    "ห้องเรียน",
] as const;

const REQUIRED_COLUMNS_UI = [
    ...REQUIRED_COLUMNS,
    "ผลการคัดกรอง",
] as const;

const TEMPLATE_COLUMNS = [
    ...REQUIRED_COLUMNS,
    "ในช่วง 2 สัปดาห์ที่ผ่านมา รู้สึกซึม เศร้า หงุดหงิด หรือสิ้นหวัง",
    "ในช่วง 2 สัปดาห์ที่ผ่านมา เบื่อ ไม่ค่อยสนใจหรือเพลิดเพลินเวลาทำสิ่งต่างๆ",
    "ในช่วง 2 สัปดาห์ที่ผ่านมา นอนหลับยาก รู้สึกง่วงทั้งวันหรือนอนมากเกินไป",
    "ในช่วง 2 สัปดาห์ที่ผ่านมา ไม่อยากอาหาร น้ำหนักลด หรือกินมากกว่าปกติ",
    "ในช่วง 2 สัปดาห์ที่ผ่านมา รู้สึกเหนื่อยล้าหรือไม่ค่อยมีพลัง",
    "ในช่วง 2 สัปดาห์ที่ผ่านมา รู้สึกแย่กับตัวเอง หรือรู้สึกว่าตัวเองล้มเหลว",
    "ในช่วง 2 สัปดาห์ที่ผ่านมา จดจ่อกับสิ่งต่างๆได้ยาก เช่น ทำการบ้าน",
    "ในช่วง 2 สัปดาห์ที่ผ่านมา พูดหรือทำอะไรช้าลงมาก จนคนอื่นสังเกตุเห็นได้",
    "ในช่วง 2 สัปดาห์ที่ผ่านมา คิดว่าถ้าตายไปเสียจะดีกว่า",
    "ใน 1 เดือนที่ผ่านมา มีช่วงไหนที่คุณคิดอยากตาย หรือไม่คิดอยากมีชีวิตอยู่อย่างจริงจังหรือไม่",
    "ตลอดชีวิตที่ผ่านมา คุณเคยพยายามที่ทำให้ตัวเองตายหรือลงมือฆ่าตัวตายหรือไม่",
] as const;

const TEMPLATE_EXAMPLE_ROW = [
    "00123",
    "",
    "สมชาย",
    "ใจดี",
    "ชาย",
    "15",
    "ม.3/1",
    PHQA_SCORE_OPTIONS[0].label,
    PHQA_SCORE_OPTIONS[1].label,
    PHQA_SCORE_OPTIONS[0].label,
    PHQA_SCORE_OPTIONS[1].label,
    PHQA_SCORE_OPTIONS[0].label,
    PHQA_SCORE_OPTIONS[0].label,
    PHQA_SCORE_OPTIONS[1].label,
    PHQA_SCORE_OPTIONS[0].label,
    PHQA_SCORE_OPTIONS[0].label,
    "ไม่ใช่",
    "ไม่ใช่",
] as const;

const UPLOAD_ERROR_TITLE = "อัปโหลดไฟล์ไม่สำเร็จ";
const NATIONAL_ID_TEMPLATE_HINT =
    "กรอกเป็นข้อความ ใช้เลขประจำตัวประชาชน 13 หลัก หรือ G ตามด้วยตัวเลข 12 หลัก เช่น G012345678901 ใช้เลขที่ได้รับจริง หากยังไม่มีให้เว้นว่าง";
const STUDENT_ID_TEMPLATE_HINT =
    "กรอกรหัสนักเรียนเป็นข้อความให้ตรงกับทะเบียน รวมเลขศูนย์นำหน้า เช่น 00123";
const UPLOAD_ERROR_DESCRIPTION =
    "กรุณาตรวจสอบรายละเอียดด้านล่างแล้วลองอีกครั้ง";
const PHQA_TEMPLATE_START_COLUMN = REQUIRED_COLUMNS.length + 1;
const PHQA_TEMPLATE_END_COLUMN = PHQA_TEMPLATE_START_COLUMN + 8;
const PHQA_DROPDOWN_FORMULA = `"${PHQA_SCORE_OPTIONS.map((option) => option.label).join(",")}"`;

async function downloadStudentImportTemplate(): Promise<void> {
    const ExcelJS = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Form Responses 1");

    worksheet.addRow(TEMPLATE_COLUMNS);
    worksheet.addRow(TEMPLATE_EXAMPLE_ROW);
    worksheet.columns = TEMPLATE_COLUMNS.map((header) => ({
        header,
        key: header,
        width: Math.min(Math.max(header.length + 6, 14), 48),
    }));
    worksheet.getRow(1).font = { bold: true };
    worksheet.getCell("A1").note = STUDENT_ID_TEMPLATE_HINT;
    worksheet.getColumn("A").numFmt = "@";
    worksheet.getCell("B1").note = NATIONAL_ID_TEMPLATE_HINT;
    worksheet.getColumn("B").numFmt = "@";
    worksheet.views = [{ state: "frozen", ySplit: 1 }];

    for (let rowNumber = 2; rowNumber <= MAX_IMPORT_ROW_COUNT + 1; rowNumber++) {
        for (
            let columnNumber = PHQA_TEMPLATE_START_COLUMN;
            columnNumber <= PHQA_TEMPLATE_END_COLUMN;
            columnNumber++
        ) {
            worksheet.getCell(rowNumber, columnNumber).dataValidation = {
                type: "list",
                allowBlank: false,
                formulae: [PHQA_DROPDOWN_FORMULA],
                showErrorMessage: true,
                errorStyle: "stop",
                errorTitle: "คำตอบ PHQ-A ไม่รองรับ",
                error: "กรุณาเลือกข้อความคำตอบจากรายการที่กำหนด",
            };
        }
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "student-import-template.xlsx";
    link.click();
    URL.revokeObjectURL(url);
}

interface ExcelUploaderProps {
    onDataParsed: (data: ParsedStudent[], errors?: string[]) => void;
}

export function ExcelUploader({ onDataParsed }: ExcelUploaderProps) {
    const [isDragging, setIsDragging] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [isTemplateLoading, setIsTemplateLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFile = async (file: File): Promise<void> => {
        if (isLoading) {
            return;
        }

        const isXlsxFile =
            file.type ===
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
            file.name.toLowerCase().endsWith(".xlsx");

        if (!isXlsxFile) {
            setError("กรุณาอัพโหลดไฟล์ Excel (.xlsx) เท่านั้น");
            resetFileInput();
            return;
        }

        if (file.size > MAX_IMPORT_FILE_SIZE_BYTES) {
            setError(
                `ไฟล์มีขนาดใหญ่เกินไป (สูงสุด ${Math.floor(MAX_IMPORT_FILE_SIZE_BYTES / (1024 * 1024))}MB)`,
            );
            resetFileInput();
            return;
        }

        setIsLoading(true);
        setError(null);

        try {
            // Read file
            const buffer = await file.arrayBuffer();
            const result = await parseExcelBuffer(buffer);

            if (!result.success && result.errors.length > 0) {
                setError(result.errors.join("\n"));
            }

            if (result.data.length > 0) {
                onDataParsed(result.data, result.errors);
            } else if (result.errors.length === 0) {
                setError("ไม่พบข้อมูลนักเรียนในไฟล์");
            }
        } catch {
            setError("เกิดข้อผิดพลาดในการอ่านไฟล์");
        } finally {
            setIsLoading(false);
            resetFileInput();
        }
    };

    const handleDrop = (e: React.DragEvent): void => {
        e.preventDefault();
        setIsDragging(false);
        if (isLoading) {
            return;
        }

        if (e.dataTransfer.files.length > 1) {
            setError("กรุณาเลือกไฟล์ Excel เพียง 1 ไฟล์ต่อการนำเข้า");
            return;
        }

        const file = e.dataTransfer.files[0];
        if (file) {
            handleFile(file);
        }
    };

    const handleDragOver = (e: React.DragEvent): void => {
        e.preventDefault();
        if (isLoading) {
            return;
        }
        setIsDragging(true);
    };

    const handleDragLeave = (): void => {
        setIsDragging(false);
    };

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>): void => {
        const file = e.target.files?.[0];
        if (file) {
            handleFile(file);
        }
    };

    const handleTemplateDownload = async (): Promise<void> => {
        if (isTemplateLoading) {
            return;
        }

        setIsTemplateLoading(true);
        try {
            await downloadStudentImportTemplate();
        } catch {
            setError("ไม่สามารถดาวน์โหลด template ได้ กรุณาลองใหม่อีกครั้ง");
        } finally {
            setIsTemplateLoading(false);
        }
    };

    const handleDismissError = (): void => {
        setError(null);
    };

    const resetFileInput = (): void => {
        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
    };

    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-emerald-100 bg-surface p-5 shadow-sm">
                <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                            <FileSpreadsheet className="h-5 w-5" />
                        </div>
                        <div>
                            <h3 className="text-base font-bold text-heading">
                                เตรียมไฟล์นำเข้าข้อมูลนักเรียน
                            </h3>
                            <div className="mt-3 grid gap-3 md:grid-cols-2">
                                <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
                                    <div className="mb-2 flex items-center gap-2 text-sm font-bold text-emerald-800">
                                        <FileSpreadsheet className="h-4 w-4" />
                                        ใช้ Google Form
                                    </div>
                                    <ol className="space-y-1 text-sm leading-6 text-body">
                                        <li>1. เปิดชีตคำตอบของ Google Form</li>
                                        <li>
                                            2. เลือก File → Download →
                                            Microsoft Excel (.xlsx)
                                        </li>
                                        <li>3. อัปโหลดไฟล์ที่ดาวน์โหลดมา</li>
                                    </ol>
                                </div>

                                <div className="rounded-xl border border-sky-100 bg-sky-50/60 p-3">
                                    <div className="mb-2 flex items-center gap-2 text-sm font-bold text-sky-800">
                                        <ListChecks className="h-4 w-4" />
                                        กรอกเองจาก template
                                    </div>
                                    <ol className="space-y-1 text-sm leading-6 text-body">
                                        <li>1. ดาวน์โหลด template Excel</li>
                                        <li>
                                            2. กรอกข้อมูลและเลือกข้อความคำตอบ
                                            PHQ-A จากรายการ
                                        </li>
                                        <li>3. บันทึกเป็น .xlsx แล้วอัปโหลด</li>
                                    </ol>
                                </div>
                            </div>
                            <p className="mt-2 text-xs text-body">
                                {STUDENT_ID_TEMPLATE_HINT}
                            </p>
                            <p className="mt-2 text-xs text-body">
                                {NATIONAL_ID_TEMPLATE_HINT}
                            </p>
                        </div>
                    </div>

                    <div className="grid gap-3 lg:w-[24rem]">
                        <Button
                            type="button"
                            variant="primary"
                            onClick={handleTemplateDownload}
                            disabled={isTemplateLoading}
                            aria-busy={isTemplateLoading}
                            fullWidth
                        >
                            {isTemplateLoading ? (
                                <ButtonSpinner />
                            ) : (
                                <Download className="h-4 w-4" />
                            )}
                            {isTemplateLoading
                                ? "กำลังเตรียม template…"
                                : "ดาวน์โหลด template Excel"}
                        </Button>
                        <div className="rounded-xl border border-subtle bg-gray-50 p-3">
                            <div className="mb-2 flex items-center gap-2 text-sm font-bold text-heading">
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                คอลัมน์ที่จำเป็นต้องมีในไฟล์
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {REQUIRED_COLUMNS_UI.map((column) => (
                                    <span
                                        key={column}
                                        className="rounded-md border border-subtle bg-surface px-2 py-1 text-xs font-medium text-body"
                                    >
                                        {column}
                                    </span>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onClick={() => {
                    if (!isLoading) {
                        fileInputRef.current?.click();
                    }
                }}
                role="button"
                tabIndex={isLoading ? -1 : 0}
                aria-busy={isLoading}
                aria-disabled={isLoading}
                onKeyDown={(event) => {
                    if (
                        !isLoading &&
                        (event.key === "Enter" || event.key === " ")
                    ) {
                        event.preventDefault();
                        fileInputRef.current?.click();
                    }
                }}
                className={`
                    border-2 border-dashed rounded-2xl p-6 sm:p-12 text-center cursor-pointer
                    transition-base duration-300 transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus
                    ${
                        isLoading
                            ? "border-control bg-selection cursor-wait"
                            : isDragging
                                ? "border-focus bg-selection scale-102 shadow-lg"
                                : "border-control hover:border-focus hover:bg-selection hover:shadow-md"
                    }
                `}
            >
                <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={handleFileSelect}
                    className="hidden"
                    disabled={isLoading}
                />

                {isLoading ? (
                    <div className="flex flex-col items-center gap-4">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-500" />
                        <p className="text-body font-medium">
                            กำลังอ่านไฟล์…
                        </p>
                    </div>
                ) : (
                    <div className="flex flex-col items-center gap-4">
                        <div
                            className={`w-20 h-20 rounded-full flex items-center justify-center transition-base duration-300 ${isDragging ? "bg-emerald-100 scale-110" : "bg-emerald-50"}`}
                        >
                            <Upload
                                className={`w-10 h-10 transition-colors ${isDragging ? "text-emerald-600" : "text-emerald-400"}`}
                            />
                        </div>
                        <div>
                            <p className="text-xl font-bold text-body mb-2">
                                อัปโหลดไฟล์ Excel จาก Google Form หรือ template
                            </p>
                            <p className="text-sm text-muted-on-tint bg-surface px-4 py-1 rounded-full border border-emerald-100 inline-block">
                                ลากไฟล์ .xlsx มาวาง หรือคลิกเพื่อเลือกไฟล์
                            </p>
                        </div>
                    </div>
                )}
            </div>

            <ImportErrorModal
                error={error}
                title={UPLOAD_ERROR_TITLE}
                description={UPLOAD_ERROR_DESCRIPTION}
                onClose={handleDismissError}
            />
        </div>
    );
}
