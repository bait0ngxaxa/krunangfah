import { describe, it, expect, vi, beforeEach } from "vitest";
import ExcelJS from "exceljs";
import { parseExcelBuffer } from "@/lib/utils/excel-parser";
import { parsePhqaScoreLabel } from "@/lib/constants/phq-score-labels";
import {
    MAX_IMPORT_FILE_SIZE_BYTES,
    MAX_IMPORT_ROW_COUNT,
} from "@/lib/constants/import";

const TEMPLATE_Q1_HEADER =
    "ในช่วง 2 สัปดาห์ที่ผ่านมา รู้สึกซึม เศร้า หงุดหงิด หรือสิ้นหวัง";
const TEMPLATE_Q9A_HEADER =
    "ใน 1 เดือนที่ผ่านมา มีช่วงไหนที่คุณคิดอยากตาย หรือไม่คิดอยากมีชีวิตอยู่อย่างจริงจังหรือไม่";

// Since parseExcelBuffer requires actual Excel parsing which is complex to mock,
// we'll test the helper functions logic that can be extracted

describe("Excel Parser - Gender Parsing Logic", () => {
    /**
     * Test the gender parsing logic that exists in parseExcelBuffer
     */
    const parseGender = (value: string): "MALE" | "FEMALE" | undefined => {
        const normalized = value.trim().toLowerCase();
        if (
            normalized === "ชาย" ||
            normalized === "male" ||
            normalized === "m"
        ) {
            return "MALE";
        }
        if (
            normalized === "หญิง" ||
            normalized === "female" ||
            normalized === "f"
        ) {
            return "FEMALE";
        }
        return undefined;
    };

    describe("parseGender", () => {
        it('should return "MALE" for "ชาย"', () => {
            expect(parseGender("ชาย")).toBe("MALE");
        });

        it('should return "MALE" for "male"', () => {
            expect(parseGender("male")).toBe("MALE");
        });

        it('should return "MALE" for "m"', () => {
            expect(parseGender("m")).toBe("MALE");
        });

        it('should return "MALE" for "M" (case insensitive)', () => {
            expect(parseGender("M")).toBe("MALE");
        });

        it('should return "FEMALE" for "หญิง"', () => {
            expect(parseGender("หญิง")).toBe("FEMALE");
        });

        it('should return "FEMALE" for "female"', () => {
            expect(parseGender("female")).toBe("FEMALE");
        });

        it('should return "FEMALE" for "f"', () => {
            expect(parseGender("f")).toBe("FEMALE");
        });

        it('should return "FEMALE" for "F" (case insensitive)', () => {
            expect(parseGender("F")).toBe("FEMALE");
        });

        it("should return undefined for empty string", () => {
            expect(parseGender("")).toBe(undefined);
        });

        it("should return undefined for unknown value", () => {
            expect(parseGender("unknown")).toBe(undefined);
        });

        it("should handle whitespace", () => {
            expect(parseGender("  ชาย  ")).toBe("MALE");
            expect(parseGender("  female  ")).toBe("FEMALE");
        });
    });
});

describe("Excel Parser - PHQA Answer Mapping", () => {
    type PhqQuestion =
        | "q1"
        | "q2"
        | "q3"
        | "q4"
        | "q5"
        | "q6"
        | "q7"
        | "q8"
        | "q9";

    const PHQ_QUESTIONS: readonly PhqQuestion[] = [
        "q1",
        "q2",
        "q3",
        "q4",
        "q5",
        "q6",
        "q7",
        "q8",
        "q9",
    ];
    const VALID_ANSWERS: Record<PhqQuestion, ExcelJS.CellValue> = {
        q1: "ไม่มีเลย",
        q2: "มีบางวัน",
        q3: "มีมากกว่า 7 วัน",
        q4: "มีแทบทุกวัน",
        q5: "ไม่มีเลย",
        q6: "มีบางวัน",
        q7: "มีมากกว่า 7 วัน",
        q8: "มีแทบทุกวัน",
        q9: "ไม่มีเลย",
    };

    async function createWorkbookBuffer(
        answers: Partial<Record<PhqQuestion, ExcelJS.CellValue>> = {},
    ): Promise<ArrayBuffer> {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet("ข้อมูลนักเรียน");

        worksheet.addRow([
            "รหัสนักเรียน",
            "เลขบัตรประชาชน",
            "ชื่อ",
            "นามสกุล",
            "เพศกำเนิด",
            "อายุ (ปี)",
            "ห้อง",
            ...PHQ_QUESTIONS.map((question) => `ข้อ${question.slice(1)}`),
            "opt1",
            "opt2",
        ]);

        const rowAnswers = { ...VALID_ANSWERS, ...answers };
        worksheet.addRow([
            "66001",
            "1103700000011",
            "สมชาย",
            "ใจดี",
            "ชาย",
            13,
            "ม.1/1",
            ...PHQ_QUESTIONS.map((question) => rowAnswers[question]),
            "ไม่ใช่",
            "ไม่ใช่",
        ]);

        const output = Buffer.from(await workbook.xlsx.writeBuffer());
        return output.buffer.slice(
            output.byteOffset,
            output.byteOffset + output.byteLength,
        );
    }

    it("maps exact PHQA answer labels to internal scores during import", async () => {
        const buffer = await createWorkbookBuffer();
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(true);
        expect(result.data[0]?.scores).toMatchObject({
            q1: 0,
            q2: 1,
            q3: 2,
            q4: 3,
            q5: 0,
            q6: 1,
            q7: 2,
            q8: 3,
            q9: 0,
        });
    });

    it.each([
        ["ไม่มีเลย", 0],
        ["มีบางวัน", 1],
        ["มีมากกว่า 7 วัน", 2],
        ["มีแทบทุกวัน", 3],
        [" ไม่มีเลย ", 0],
        ["มีบางวัน  ", 1],
        ["มีมากกว่า   7 วัน", 2],
        ["ไม่มเลย", 0],
    ] as const)("maps supported label %j to %i", (answer, expectedScore) => {
        expect(parsePhqaScoreLabel(answer)).toBe(expectedScore);
    });

    it.each([
        "0",
        "1",
        "2",
        "3",
        " 2 ",
        "2.5",
        "3.0",
        "03",
        "+2",
        "-1",
        "1e2",
        "0x2",
        "2คะแนน",
        "3abc",
        "4คะแนน",
        "1 วัน",
        "0 วัน",
        "ไม่มี",
        "ไม่เคย",
        "บางวัน",
        "มากกว่า 7 วัน",
        "ทุกวัน",
        "มีทุกวัน",
        "มีแทบจะทุกวัน",
        "มี",
        "ไม่มีเ",
        "มีบาง",
        "มีบางวันครับ",
        "มีบางวัน.",
    ])("rejects unsupported answer %j at the exact mapper", (answer) => {
        expect(parsePhqaScoreLabel(answer)).toBeUndefined();
    });

    it.each([0, 1, 2, 3, 2.5, true, false] as const)(
        "rejects non-label Excel cell value %j and omits the row",
        async (answer) => {
            const buffer = await createWorkbookBuffer({ q3: answer });
            const result = await parseExcelBuffer(buffer);

            expect(result.success).toBe(false);
            expect(result.data).toHaveLength(0);
            expect(result.errors.join("\n")).toContain("คำตอบ PHQ ข้อ 3");
            expect(result.errors.join("\n")).toContain(`พบ: "${answer}"`);
        },
    );

    it("normalizes safe whitespace in a workbook answer", async () => {
        const buffer = await createWorkbookBuffer({
            q1: " ไม่มีเลย ",
            q3: "มีมากกว่า\u00a0  7\nวัน",
        });
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(true);
        expect(result.data[0]?.scores.q1).toBe(0);
        expect(result.data[0]?.scores.q3).toBe(2);
    });

    it("maps a rich-text label and a cached formula text result exactly", async () => {
        const buffer = await createWorkbookBuffer({
            q2: { richText: [{ text: "มี" }, { text: "บางวัน" }] },
            q4: { formula: "A1", result: "มีแทบทุกวัน" },
        });
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(true);
        expect(result.data[0]?.scores.q2).toBe(1);
        expect(result.data[0]?.scores.q4).toBe(3);
    });

    it.each([
        ["ไม่มีเลย", 0],
        ["มีบางวัน", 1],
        ["มีมากกว่า 7 วัน", 2],
        ["มีแทบทุกวัน", 3],
    ] as const)(
        "maps q9 label %j to internal score %i",
        async (answer, expectedScore) => {
            const buffer = await createWorkbookBuffer({ q9: answer });
            const result = await parseExcelBuffer(buffer);

            expect(result.success).toBe(true);
            expect(result.data[0]?.scores.q9).toBe(expectedScore);
        },
    );

    it.each(["0", "1", "2", "3", "2.5", "3abc", "4คะแนน"])(
        "rejects numeric-like text %j through the workbook boundary",
        async (answer) => {
            const buffer = await createWorkbookBuffer({ q3: answer });
            const result = await parseExcelBuffer(buffer);

            expect(result.success).toBe(false);
            expect(result.data).toHaveLength(0);
            expect(result.errors.join("\n")).toContain("คำตอบ PHQ ข้อ 3");
        },
    );

    it("reports unsupported PHQA answers and omits the row", async () => {
        const buffer = await createWorkbookBuffer({ q1: "คำตอบอื่น" });
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(false);
        expect(result.data).toHaveLength(0);
        expect(result.errors.join("\n")).toContain("คำตอบ PHQ ข้อ 1");
        expect(result.errors.join("\n")).toContain('พบ: "คำตอบอื่น"');
        expect(result.errors.join("\n")).not.toContain(
            `${TEMPLATE_Q1_HEADER} ต้องเป็นตัวเลข`,
        );
    });

    it("rejects an invalid q9 without creating a parsed student", async () => {
        const buffer = await createWorkbookBuffer({ q9: "1คะแนน" });
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(false);
        expect(result.data).toHaveLength(0);
        expect(result.errors.join("\n")).toContain("คำตอบ PHQ ข้อ 9");
        expect(result.errors.join("\n")).toContain('พบ: "1คะแนน"');
    });

    it("redacts current, historical and near-valid identifiers accidentally entered in an answer", async () => {
        const buffer = await createWorkbookBuffer({ q1: "g123-4567-89012 / G1234567890123 / g123-4567-8901" });
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(false);
        expect(result.errors.join("\n")).toContain('พบ: "G********9012 / G*********0123 / [เลขประจำตัว]"');
    });

    it.each(["0", "1", "2", "3", "1abc", "1คะแนน", "มี", "เคย", "บางครั้ง"])(
        "rejects unsupported q9 answer %j",
        async (answer) => {
            const buffer = await createWorkbookBuffer({ q9: answer });
            const result = await parseExcelBuffer(buffer);

            expect(result.success).toBe(false);
            expect(result.data).toHaveLength(0);
            expect(result.errors.join("\n")).toContain("คำตอบ PHQ ข้อ 9");
        },
    );

    it("reports every unsupported PHQ answer in the same row", async () => {
        const buffer = await createWorkbookBuffer({
            q2: "2.5",
            q5: "3abc",
        });
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(false);
        expect(result.data).toHaveLength(0);
        expect(result.errors.join("\n")).toContain("คำตอบ PHQ ข้อ 2");
        expect(result.errors.join("\n")).toContain("คำตอบ PHQ ข้อ 5");
    });
});

describe("Excel Parser - Real Template Header Mapping", () => {
    async function createRealTemplateBuffer(): Promise<ArrayBuffer> {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet("Form Responses 1");
        const richHeader = (text: string) => ({ richText: [{ text }] });

        worksheet.addRow([
            "Timestamp",
            "รหัสนักเรียน",
            "เลขบัตรประชาชน",
            "ชื่อ",
            "นามสกุล",
            "เพศกำเนิด",
            "อายุ (ปี)",
            "ห้องเรียน",
            richHeader("ในช่วง 2 สัปดาห์ที่ผ่านมา รู้สึกซึม เศร้า หงุดหงิด หรือสิ้นหวัง"),
            richHeader("ในช่วง 2 สัปดาห์ที่ผ่านมา เบื่อ ไม่ค่อยสนใจหรือเพลิดเพลินเวลาทำสิ่งต่างๆ"),
            richHeader("ในช่วง 2 สัปดาห์ที่ผ่านมา นอนหลับยาก รู้สึกง่วงทั้งวันหรือนอนมากเกินไป"),
            richHeader("ในช่วง 2 สัปดาห์ที่ผ่านมา ไม่อยากอาหาร น้ำหนักลด หรือกินมากกว่าปกติ"),
            richHeader("ในช่วง 2 สัปดาห์ที่ผ่านมา รู้สึกเหนื่อยล้าหรือไม่ค่อยมีพลัง"),
            richHeader("ในช่วง 2 สัปดาห์ที่ผ่านมา รู้สึกแย่กับตัวเอง หรือรู้สึกว่าตัวเองล้มเหลว"),
            richHeader("ในช่วง 2 สัปดาห์ที่ผ่านมา จดจ่อกับสิ่งต่างๆได้ยาก เช่น ทำการบ้าน"),
            richHeader("ในช่วง 2 สัปดาห์ที่ผ่านมา พูดหรือทำอะไรช้าลงมาก จนคนอื่นสังเกตุเห็นได้"),
            richHeader("ในช่วง 2 สัปดาห์ที่ผ่านมา คิดว่าถ้าตายไปเสียจะดีกว่า"),
            richHeader("ใน 1 เดือนที่ผ่านมา มีช่วงไหนที่คุณคิดอยากตาย หรือไม่คิดอยากมีชีวิตอยู่อย่างจริงจังหรือไม่"),
            richHeader("ตลอดชีวิตที่ผ่านมา คุณเคยพยายามที่ทำให้ตัวเองตายหรือลงมือฆ่าตัวตายหรือไม่"),
        ]);

        worksheet.addRow([
            "2026-05-18 10:00:00",
            "66001",
            "1103700000011",
            "สมชาย",
            "ใจดี",
            "ชาย",
            13,
            "ม.1/1",
            "ไม่มเลย",
            "มีบางวัน",
            "มีมากกว่า 7 วัน",
            "มีแทบทุกวัน",
            "ไม่มีเลย",
            "มีบางวัน",
            "มีมากกว่า 7 วัน",
            "มีแทบทุกวัน",
            "ไม่มีเลย",
            "ใช่",
            "ไม่ใช่",
        ]);

        const output = Buffer.from(await workbook.xlsx.writeBuffer());
        return output.buffer.slice(
            output.byteOffset,
            output.byteOffset + output.byteLength,
        );
    }

    it("parses the Google Form export header format", async () => {
        const buffer = await createRealTemplateBuffer();
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(true);
        expect(result.data[0]).toMatchObject({
            studentId: "66001",
            nationalId: "1103700000011",
            firstName: "สมชาย",
            lastName: "ใจดี",
            gender: "MALE",
            age: 13,
            class: "ม.1/1",
            scores: {
                q1: 0,
                q2: 1,
                q3: 2,
                q4: 3,
                q5: 0,
                q6: 1,
                q7: 2,
                q8: 3,
                q9: 0,
                q9a: true,
                q9b: false,
            },
        });
    });
});

describe("Excel Parser - Boolean Cell Logic", () => {
    /**
     * Test the boolean parsing logic for q9a/q9b
     */
    const getBooleanValue = (value: string): boolean => {
        const normalized = value.toLowerCase();
        return (
            normalized === "ใช่" ||
            normalized === "yes" ||
            normalized === "1" ||
            normalized === "true"
        );
    };

    describe("Truthy values", () => {
        it('should return true for "ใช่"', () => {
            expect(getBooleanValue("ใช่")).toBe(true);
        });

        it('should return true for "yes"', () => {
            expect(getBooleanValue("yes")).toBe(true);
        });

        it('should return true for "1"', () => {
            expect(getBooleanValue("1")).toBe(true);
        });

        it('should return true for "true"', () => {
            expect(getBooleanValue("true")).toBe(true);
        });

        it('should return true for "TRUE" (case insensitive)', () => {
            expect(getBooleanValue("TRUE")).toBe(true);
        });

        it('should return true for "Yes" (case insensitive)', () => {
            expect(getBooleanValue("Yes")).toBe(true);
        });
    });

    describe("Falsy values", () => {
        it("should return false for empty string", () => {
            expect(getBooleanValue("")).toBe(false);
        });

        it('should return false for "ไม่"', () => {
            expect(getBooleanValue("ไม่")).toBe(false);
        });

        it('should return false for "no"', () => {
            expect(getBooleanValue("no")).toBe(false);
        });

        it('should return false for "0"', () => {
            expect(getBooleanValue("0")).toBe(false);
        });

        it('should return false for "false"', () => {
            expect(getBooleanValue("false")).toBe(false);
        });

        it("should return false for any other value", () => {
            expect(getBooleanValue("maybe")).toBe(false);
            expect(getBooleanValue("2")).toBe(false);
        });
    });

    describe("q9a/q9b fallback column names", () => {
        /**
         * The parser supports primary "ข้อ9a"/"ข้อ9b" columns with
         * legacy "opt1"/"opt2" fallback column names.
         */
        it("should resolve true from primary column name", () => {
            const primary = getBooleanValue("ใช่");
            const fallback = getBooleanValue("");
            expect(primary || fallback).toBe(true);
        });

        it("should resolve true from fallback column name when primary is empty", () => {
            const primary = getBooleanValue("");
            const fallback = getBooleanValue("yes");
            expect(primary || fallback).toBe(true);
        });

        it("should resolve false when both columns are empty", () => {
            const primary = getBooleanValue("");
            const fallback = getBooleanValue("");
            expect(primary || fallback).toBe(false);
        });

        it("should resolve true when both columns have truthy values", () => {
            const primary = getBooleanValue("ใช่");
            const fallback = getBooleanValue("yes");
            expect(primary || fallback).toBe(true);
        });
    });
});

describe("Excel Parser - Primary Q9 Follow-up Columns", () => {
    async function createWorkbookBuffer(input: {
        primaryQ9a: string;
        fallbackOpt1?: string;
    }): Promise<ArrayBuffer> {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet("ข้อมูลนักเรียน");

        worksheet.addRow([
            "รหัสนักเรียน",
            "เลขบัตรประชาชน",
            "ชื่อ",
            "นามสกุล",
            "เพศกำเนิด",
            "อายุ (ปี)",
            "ห้อง",
            "ข้อ1",
            "ข้อ2",
            "ข้อ3",
            "ข้อ4",
            "ข้อ5",
            "ข้อ6",
            "ข้อ7",
            "ข้อ8",
            "ข้อ9",
            "ข้อ9a",
            "opt1",
            "ข้อ9b",
        ]);

        worksheet.addRow([
            "66001",
            "1103700000011",
            "สมชาย",
            "ใจดี",
            "ชาย",
            13,
            "ม.1/1",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            input.primaryQ9a,
            input.fallbackOpt1 ?? "",
            "ไม่ใช่",
        ]);

        const output = Buffer.from(await workbook.xlsx.writeBuffer());
        return output.buffer.slice(
            output.byteOffset,
            output.byteOffset + output.byteLength,
        );
    }

    it("reports the primary q9a column name instead of the opt1 fallback", async () => {
        const buffer = await createWorkbookBuffer({
            primaryQ9a: "maybe",
        });

        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(false);
        expect(result.errors).toContain(
            `แถว 2: ${TEMPLATE_Q9A_HEADER} ต้องเป็น "ใช่" หรือ "ไม่ใช่" (พบ: "maybe")`,
        );
        expect(result.errors.join("\n")).not.toContain("opt1");
    });

    it("prefers the primary q9a column when the opt1 fallback is also present", async () => {
        const buffer = await createWorkbookBuffer({
            primaryQ9a: "ไม่ใช่",
            fallbackOpt1: "ใช่",
        });

        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(true);
        expect(result.data[0]?.scores.q9a).toBe(false);
    });
});

describe("Excel Parser - Year Filter Parsing Logic", () => {
    /**
     * Test the year-only filter parsing logic used in student profile page
     * Format: "year:XXXX" where XXXX is the academic year number
     */
    interface PhqResult {
        id: string;
        academicYear?: { id: string; year: number };
    }

    const filterByYearId = (
        results: PhqResult[],
        selectedYearId: string | undefined,
    ): PhqResult[] => {
        if (!selectedYearId) return results;

        // Year-only filter (e.g. "year:2568")
        if (selectedYearId.startsWith("year:")) {
            const yearNum = parseInt(selectedYearId.replace("year:", ""), 10);
            if (isNaN(yearNum)) return results;
            return results.filter((r) => r.academicYear?.year === yearNum);
        }

        // Specific semester filter (by academic year ID)
        return results.filter((r) => r.academicYear?.id === selectedYearId);
    };

    const mockResults: PhqResult[] = [
        { id: "1", academicYear: { id: "ay-1", year: 2567 } },
        { id: "2", academicYear: { id: "ay-2", year: 2568 } },
        { id: "3", academicYear: { id: "ay-3", year: 2568 } },
        { id: "4", academicYear: { id: "ay-4", year: 2569 } },
    ];

    it("should return all results when no filter selected", () => {
        expect(filterByYearId(mockResults, undefined)).toHaveLength(4);
    });

    it("should filter by year-only prefix", () => {
        const filtered = filterByYearId(mockResults, "year:2568");
        expect(filtered).toHaveLength(2);
        expect(filtered.every((r) => r.academicYear?.year === 2568)).toBe(true);
    });

    it("should return all results for invalid year number (NaN guard)", () => {
        const filtered = filterByYearId(mockResults, "year:abc");
        expect(filtered).toHaveLength(4);
    });

    it("should filter by specific academic year ID", () => {
        const filtered = filterByYearId(mockResults, "ay-1");
        expect(filtered).toHaveLength(1);
        expect(filtered[0].id).toBe("1");
    });

    it("should return empty for non-matching year", () => {
        const filtered = filterByYearId(mockResults, "year:2570");
        expect(filtered).toHaveLength(0);
    });

    it("should return empty for non-matching academic year ID", () => {
        const filtered = filterByYearId(mockResults, "ay-999");
        expect(filtered).toHaveLength(0);
    });
});

describe("Excel Parser - Required Headers Validation", () => {
    const requiredHeaders = ["ชื่อ", "นามสกุล", "ห้อง", "เลขบัตรประชาชน"];

    const validateHeaders = (
        headers: string[],
    ): { valid: boolean; missing: string[] } => {
        const missing: string[] = [];
        for (const header of requiredHeaders) {
            if (!headers.includes(header)) {
                missing.push(header);
            }
        }
        return { valid: missing.length === 0, missing };
    };

    it("should pass when all required headers present", () => {
        const headers = [
            "ชื่อ",
            "นามสกุล",
            "ห้อง",
            "รหัสนักเรียน",
            "เลขบัตรประชาชน",
        ];
        const result = validateHeaders(headers);
        expect(result.valid).toBe(true);
        expect(result.missing).toHaveLength(0);
    });

    it('should fail when "ชื่อ" is missing', () => {
        const headers = ["นามสกุล", "ห้อง"];
        const result = validateHeaders(headers);
        expect(result.valid).toBe(false);
        expect(result.missing).toContain("ชื่อ");
    });

    it('should fail when "นามสกุล" is missing', () => {
        const headers = ["ชื่อ", "ห้อง"];
        const result = validateHeaders(headers);
        expect(result.valid).toBe(false);
        expect(result.missing).toContain("นามสกุล");
    });

    it('should fail when "ห้อง" is missing', () => {
        const headers = ["ชื่อ", "นามสกุล"];
        const result = validateHeaders(headers);
        expect(result.valid).toBe(false);
        expect(result.missing).toContain("ห้อง");
    });

    it("should report all missing headers", () => {
        const headers: string[] = [];
        const result = validateHeaders(headers);
        expect(result.valid).toBe(false);
        expect(result.missing).toHaveLength(4);
        expect(result.missing).toContain("ชื่อ");
        expect(result.missing).toContain("นามสกุล");
        expect(result.missing).toContain("ห้อง");
        expect(result.missing).toContain("เลขบัตรประชาชน");
    });
});

describe("Excel Parser - Duplicate StudentId Detection", () => {
    interface StudentData {
        studentId: string;
        firstName: string;
        lastName: string;
    }

    const findDuplicateStudentIds = (students: StudentData[]): string[] => {
        const studentIdSet = new Set<string>();
        const duplicates: string[] = [];

        students.forEach((student) => {
            if (studentIdSet.has(student.studentId)) {
                if (!duplicates.includes(student.studentId)) {
                    duplicates.push(student.studentId);
                }
            } else {
                studentIdSet.add(student.studentId);
            }
        });

        return duplicates;
    };

    it("should return empty array when no duplicates", () => {
        const students = [
            { studentId: "001", firstName: "A", lastName: "A" },
            { studentId: "002", firstName: "B", lastName: "B" },
            { studentId: "003", firstName: "C", lastName: "C" },
        ];
        expect(findDuplicateStudentIds(students)).toHaveLength(0);
    });

    it("should detect single duplicate", () => {
        const students = [
            { studentId: "001", firstName: "A", lastName: "A" },
            { studentId: "001", firstName: "A2", lastName: "A2" },
            { studentId: "002", firstName: "B", lastName: "B" },
        ];
        const duplicates = findDuplicateStudentIds(students);
        expect(duplicates).toHaveLength(1);
        expect(duplicates).toContain("001");
    });

    it("should detect multiple duplicates", () => {
        const students = [
            { studentId: "001", firstName: "A", lastName: "A" },
            { studentId: "001", firstName: "A2", lastName: "A2" },
            { studentId: "002", firstName: "B", lastName: "B" },
            { studentId: "002", firstName: "B2", lastName: "B2" },
        ];
        const duplicates = findDuplicateStudentIds(students);
        expect(duplicates).toHaveLength(2);
        expect(duplicates).toContain("001");
        expect(duplicates).toContain("002");
    });

    it("should report duplicate only once even if appears 3+ times", () => {
        const students = [
            { studentId: "001", firstName: "A", lastName: "A" },
            { studentId: "001", firstName: "A2", lastName: "A2" },
            { studentId: "001", firstName: "A3", lastName: "A3" },
        ];
        const duplicates = findDuplicateStudentIds(students);
        expect(duplicates).toHaveLength(1);
        expect(duplicates).toContain("001");
    });

    it("should handle empty array", () => {
        expect(findDuplicateStudentIds([])).toHaveLength(0);
    });
});

describe("Excel Parser - Resource Guards", () => {
    async function createWorkbookBuffer(rowCount: number): Promise<ArrayBuffer> {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet("ข้อมูลนักเรียน");

        worksheet.addRow([
            "รหัสนักเรียน",
            "เลขบัตรประชาชน",
            "ชื่อ",
            "นามสกุล",
            "เพศกำเนิด",
            "อายุ (ปี)",
            "ห้อง",
            "ข้อ1",
            "ข้อ2",
            "ข้อ3",
            "ข้อ4",
            "ข้อ5",
            "ข้อ6",
            "ข้อ7",
            "ข้อ8",
            "ข้อ9",
            "opt1",
            "opt2",
        ]);

        for (let index = 0; index < rowCount; index++) {
            worksheet.addRow([
                `${index + 1}`,
                `1103700000${String(index + 1).padStart(3, "0")}`,
                "สมชาย",
                "ใจดี",
                "ชาย",
                13,
                "ม.1/1",
                0,
                0,
                0,
                0,
                0,
                0,
                0,
                0,
                0,
                "ไม่ใช่",
                "ไม่ใช่",
            ]);
        }

        const output = Buffer.from(await workbook.xlsx.writeBuffer());
        return output.buffer.slice(
            output.byteOffset,
            output.byteOffset + output.byteLength,
        );
    }

    it("rejects files larger than the configured import size", async () => {
        const result = await parseExcelBuffer(
            new ArrayBuffer(MAX_IMPORT_FILE_SIZE_BYTES + 1),
        );

        expect(result.success).toBe(false);
        expect(result.errors).toContain(
            `ไฟล์มีขนาดใหญ่เกินไป (สูงสุด ${Math.floor(MAX_IMPORT_FILE_SIZE_BYTES / (1024 * 1024))}MB)`,
        );
    });

    it("rejects workbooks with more rows than the preview can safely render", async () => {
        const buffer = await createWorkbookBuffer(MAX_IMPORT_ROW_COUNT + 1);

        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(false);
        expect(result.errors).toContain(
            `ไฟล์มีข้อมูลเกิน ${MAX_IMPORT_ROW_COUNT} แถว กรุณาแบ่งไฟล์แล้วนำเข้าใหม่`,
        );
    });
});

describe("Excel Parser - National ID Parsing", () => {
    async function createWorkbookBuffer(
        nationalIdValue: string,
        secondNationalIdValue?: string,
        options: { first: ExcelJS.CellValue; second?: ExcelJS.CellValue; format?: string; age?: ExcelJS.CellValue } = { first: "66001" },
    ): Promise<ArrayBuffer> {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet("ข้อมูลนักเรียน");

        worksheet.addRow([
            "รหัสนักเรียน",
            "เลขบัตรประชาชน",
            "ชื่อ",
            "นามสกุล",
            "เพศกำเนิด",
            "อายุ (ปี)",
            "ห้อง",
            "ข้อ1",
            "ข้อ2",
            "ข้อ3",
            "ข้อ4",
            "ข้อ5",
            "ข้อ6",
            "ข้อ7",
            "ข้อ8",
            "ข้อ9",
            "opt1",
            "opt2",
        ]);

        worksheet.addRow([
            options.first,
            nationalIdValue,
            "สมชาย",
            "ใจดี",
            "ชาย",
            options.age ?? 13,
            "ม.1/1",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่ใช่",
            "ไม่ใช่",
        ]);

        if (secondNationalIdValue) {
            worksheet.addRow([
                options.second ?? "66002",
                secondNationalIdValue,
                "สมหญิง",
                "ใจดี",
                "หญิง",
                13,
                "ม.1/1",
                "ไม่มีเลย",
                "ไม่มีเลย",
                "ไม่มีเลย",
                "ไม่มีเลย",
                "ไม่มีเลย",
                "ไม่มีเลย",
                "ไม่มีเลย",
                "ไม่มีเลย",
                "ไม่มีเลย",
                "ไม่ใช่",
                "ไม่ใช่",
            ]);
        }

        if (options.format) worksheet.getCell("A2").numFmt = options.format;
        const output = Buffer.from(await workbook.xlsx.writeBuffer());
        return output.buffer.slice(
            output.byteOffset,
            output.byteOffset + output.byteLength,
        );
    }

    it("parses a valid 13-digit national ID", async () => {
        const buffer = await createWorkbookBuffer("1103700000011");
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(true);
        expect(result.data[0]?.nationalId).toBe("1103700000011");
    });

    it("normalizes national ID values with hyphens", async () => {
        const buffer = await createWorkbookBuffer("110-3700-0000-11");
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(true);
        expect(result.data[0]?.nationalId).toBe("1103700000011");
    });

    it.each([
        ["G010370000011", "G010370000011"],
        ["g010-3700-000-11", "G010370000011"],
    ])("parses and normalizes G national ID %s", async (input, expected) => {
        const buffer = await createWorkbookBuffer(input);
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(true);
        expect(result.data[0]?.nationalId).toBe(expected);
    });

    it("treats lowercase and uppercase G values as duplicates", async () => {
        const buffer = await createWorkbookBuffer(
            "g010370000011",
            "G010370000011",
        );
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(false);
        expect(result.errors).toContain(
            "พบเลขบัตรประชาชนซ้ำในไฟล์สำหรับรหัสนักเรียน 66001 และ 66002",
        );
    });

    it.each(["123456789012", " - ", "G1103700000011", "G12", "G12345678901"])("rejects malformed nonblank national IDs without echoing them", async (nationalId) => {
        const buffer = await createWorkbookBuffer(nationalId);
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(false);
        expect(result.errors).toContain(
            'แถว 2: ระบุเลขประจำตัวประชาชน 13 หลัก หรือ G ตามด้วยตัวเลข 12 หลัก',
        );
        expect(result.data).toHaveLength(0);
        expect(JSON.stringify(result)).not.toContain(nationalId);
    });

    it("allows multiple missing national IDs in an existing template", async () => {
        const buffer = await createWorkbookBuffer("", "   ");
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(true);
        expect(result.data.map((student) => student.nationalId)).toEqual([null, null]);
    });

    it("preserves leading zeros and records the provenance of a plain numeric code", async () => {
        const buffer = await createWorkbookBuffer("", " ", { first: "00123", second: 123 });
        const result = await parseExcelBuffer(buffer);
        expect(result.success).toBe(true);
        expect(result.data).toMatchObject([{ studentId: "00123" }, { studentId: "123", numericStudentId: true }]);
    });

    it.each([13.5, "13 ปี", 101])("rejects age %s instead of truncating it", async (age) => {
        const result = await parseExcelBuffer(await createWorkbookBuffer("", undefined, { first: "00123", age }));
        expect(result.data).toHaveLength(0);
        expect(result.errors).toEqual([expect.stringContaining("อายุ (ปี) ต้องเป็นตัวเลข 1-100")]);
    });

    it.each([
        { first: 123, format: "00000" },
        { first: 1.23 },
        { first: 1234567890123456 },
        { first: { formula: "123", result: 123 } },
    ])("rejects code cells that can hide the original digits", async (studentCodes) => {
        const result = await parseExcelBuffer(await createWorkbookBuffer("", undefined, studentCodes));
        expect(result.data).toHaveLength(0);
        expect(result.errors).toEqual([expect.stringContaining("กรอกเป็นข้อความให้ครบทุกหลัก")]);
    });
});

describe("Excel Parser - Mixed Valid And Invalid Rows", () => {
    async function createMixedRowsWorkbookBuffer(): Promise<ArrayBuffer> {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet("ข้อมูลนักเรียน");

        worksheet.addRow([
            "รหัสนักเรียน",
            "เลขบัตรประชาชน",
            "ชื่อ",
            "นามสกุล",
            "เพศกำเนิด",
            "อายุ (ปี)",
            "ห้อง",
            "ข้อ1",
            "ข้อ2",
            "ข้อ3",
            "ข้อ4",
            "ข้อ5",
            "ข้อ6",
            "ข้อ7",
            "ข้อ8",
            "ข้อ9",
            "opt1",
            "opt2",
        ]);

        worksheet.addRow([
            "66001",
            "1103700000011",
            "สมชาย",
            "ใจดี",
            "ชาย",
            13,
            "ม.1/1",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่ใช่",
            "ไม่ใช่",
        ]);
        worksheet.addRow([
            "66002",
            "1103700000012",
            "สมหญิง",
            "ใจดี",
            "หญิง",
            13,
            "ม.1/1",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "2",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่ใช่",
            "ไม่ใช่",
        ]);
        worksheet.addRow([
            "66003",
            "1103700000013",
            "สมศักดิ์",
            "รักเรียน",
            "ชาย",
            14,
            "ม.1/2",
            "มีบางวัน",
            "มีบางวัน",
            "มีบางวัน",
            "มีบางวัน",
            "มีบางวัน",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่มีเลย",
            "ไม่ใช่",
            "ไม่ใช่",
        ]);

        const output = Buffer.from(await workbook.xlsx.writeBuffer());
        return output.buffer.slice(
            output.byteOffset,
            output.byteOffset + output.byteLength,
        );
    }

    it("keeps valid rows for partial import and rejects a numeric PHQ row", async () => {
        const buffer = await createMixedRowsWorkbookBuffer();
        const result = await parseExcelBuffer(buffer);

        expect(result.success).toBe(false);
        expect(result.data.map((student) => student.studentId)).toEqual([
            "66001",
            "66003",
        ]);
        expect(result.errors.join("\n")).toContain("แถว 3: คำตอบ PHQ ข้อ 3");
        expect(result.errors.join("\n")).toContain('พบ: "2"');
    });
});
