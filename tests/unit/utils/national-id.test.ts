import { describe, expect, it } from "vitest";
import {
    isValidNationalId,
    maskNationalId,
    NATIONAL_ID_MAX_LENGTH,
    normalizeImportNationalId,
    normalizeNationalId,
    normalizeNationalIdInput,
    normalizeOptionalNationalId,
    redactNationalIds,
} from "@/lib/utils/national-id";

describe("national ID utility", () => {
    it.each([
        ["1234567890123", "1234567890123"],
        ["G123456789012", "G123456789012"],
        ["g012345678901", "G012345678901"],
        ["G123-4567-89012", "G123456789012"],
        ["123-4567-89012-3", "1234567890123"],
        [" G123\u00a04567\n89012 ", "G123456789012"],
    ])("normalizes %s", (input, expected) => {
        expect(normalizeNationalId(input)).toBe(expected);
    });

    it.each(["1234567890123", "0123456789012", "G123456789012"])(
        "accepts %s",
        (nationalId) => {
            expect(isValidNationalId(nationalId)).toBe(true);
        },
    );

    it.each([
        "A1234567890123",
        "G12345678901",
        "G1234567890123",
        "G12345678901234",
        "123G4567890123",
        "GG123456789012",
        "๑๒๓๔๕๖๗๘๙๐๑๒๓",
    ])("rejects %s", (nationalId) => {
        expect(isValidNationalId(nationalId)).toBe(false);
    });

    it("normalizes optional blank values to null", () => {
        expect(normalizeOptionalNationalId(null)).toBeNull();
        expect(normalizeOptionalNationalId(undefined)).toBeNull();
        for (const normalize of [normalizeOptionalNationalId, normalizeImportNationalId]) {
            expect(normalize(" \t")).toBeNull();
            expect(normalize(" - ")).toBe("");
            expect(normalize("bad")).toBe("bad");
        }
    });

    it("accepts only valid partial UI input", () => {
        expect(normalizeNationalIdInput("g123-45 6")).toBe("G123456");
        expect(normalizeNationalIdInput("A123")).toBeNull();
        expect(normalizeNationalIdInput("123G4")).toBeNull();
        expect(normalizeNationalIdInput("GG123")).toBeNull();
        expect(normalizeNationalIdInput("")).toBe("");
        expect(normalizeNationalIdInput("-")).toBeNull();
        expect(normalizeNationalIdInput("0".repeat(NATIONAL_ID_MAX_LENGTH))).toHaveLength(13);
        expect(normalizeNationalIdInput("0".repeat(NATIONAL_ID_MAX_LENGTH + 1))).toBeNull();
        expect(normalizeNationalIdInput("G" + "0".repeat(NATIONAL_ID_MAX_LENGTH - 1))).toHaveLength(13);
        expect(normalizeNationalIdInput("G" + "0".repeat(NATIONAL_ID_MAX_LENGTH))).toBeNull();
    });

    it("masks both supported forms without removing the prefix", () => {
        expect(maskNationalId("1234567890123")).toBe("*********0123");
        expect(maskNationalId("G123456789012")).toBe("G********9012");
        expect(maskNationalId("G1234567890123")).toBe("G*********0123");
        expect(maskNationalId(null)).toBeNull();
    });

    it.each(["", "123", "G12", "G12345678901", "G12345678901234", "abc123"])("fully hides malformed values (%j)", (value) => {
        expect(maskNationalId(value)).toBe("[เลขประจำตัว]");
    });

    it("masks identifier-shaped text in import diagnostics", () => {
        expect(redactNationalIds("แถว 2: พบ g123-4567 89012-3 หรือ 1103700000011, รหัส 00123"))
            .toBe("แถว 2: พบ G*********0123 หรือ *********0011, รหัส 00123");
    });

    it("redacts current, legacy and overlength candidates without removing surrounding text", () => {
        expect(redactNationalIds("แถว 2: (g\u00a0123-4567\n89012), xG1234567890123Y; 0123456789012 - ; G12345678901234 / 12345678901234; ST001"))
            .toBe("แถว 2: (G********9012), xG*********0123Y; *********9012 - ; [เลขประจำตัว] / [เลขประจำตัว]; ST001");
    });

    it("fully redacts one-digit-short G-Codes while preserving short codes and unrelated numbers", () => {
        expect(redactNationalIds("แถว 2 ปี 2569, รหัส G00123 และ G0123456789, (G12345678901) / g\t123-4567 8901; log 87654321098"))
            .toBe("แถว 2 ปี 2569, รหัส G00123 และ G0123456789, ([เลขประจำตัว]) / [เลขประจำตัว]; log 87654321098");
    });

    it("preserves the end of an ordinary word beside a conventional identifier", () => {
        expect(redactNationalIds("log 0123456789012"))
            .toBe("log *********9012");
    });
});
