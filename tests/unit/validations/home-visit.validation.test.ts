import { describe, it, expect } from "vitest";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import {
    createHomeVisitSchema,
    deleteHomeVisitSchema,
} from "@/lib/validations/home-visit.validation";

describe("createHomeVisitSchema", () => {
    function validInput(overrides: Record<string, unknown> = {}) {
        return {
            studentId: "cmlxdhmsq003dm6to89zm40sp", // valid CUID
            idempotencyKey: "3f2b8c1e-5d4a-4c6b-9e7f-0a1b2c3d4e5f",
            visitDate: "2026-02-24",
            description: "เยี่ยมบ้านนักเรียนเรียบร้อย",
            ...overrides,
        };
    }

    it("should accept valid input", () => {
        const result = createHomeVisitSchema.safeParse(validInput());
        expect(result.success).toBe(true);
    });

    it("should coerce string date to Date object", () => {
        const result = createHomeVisitSchema.safeParse(validInput());
        if (result.success) {
            expect(result.data.visitDate).toBeInstanceOf(Date);
        }
    });

    it("should accept optional nextScheduledDate", () => {
        const result = createHomeVisitSchema.safeParse(
            validInput({ nextScheduledDate: "2026-03-15" }),
        );
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.nextScheduledDate).toBeInstanceOf(Date);
        }
    });

    it("should accept nextScheduledDate on the same day as visitDate", () => {
        const result = createHomeVisitSchema.safeParse(
            validInput({
                visitDate: "2026-03-15",
                nextScheduledDate: "2026-03-15",
            }),
        );

        expect(result.success).toBe(true);
    });

    it("should reject nextScheduledDate before visitDate", () => {
        const result = createHomeVisitSchema.safeParse(
            validInput({
                visitDate: "2026-03-15",
                nextScheduledDate: "2026-03-14",
            }),
        );

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues[0]?.path).toEqual(["nextScheduledDate"]);
        }
    });

    it("should accept optional academicYearId", () => {
        const result = createHomeVisitSchema.safeParse(
            validInput({ academicYearId: "cmlxdhmsq003dm6to89zm40sp" }),
        );
        expect(result.success).toBe(true);
    });

    it("should accept missing nextScheduledDate (optional)", () => {
        const data = validInput();
        const result = createHomeVisitSchema.safeParse(data);
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.nextScheduledDate).toBeUndefined();
        }
    });

    // ─── Invalid inputs ───

    it.each([undefined, "", "not-a-uuid", "3f2b8c1e-5d4a-1c6b-9e7f-0a1b2c3d4e5f"])(
        "should reject request key %s",
        (idempotencyKey) => {
            const result = createHomeVisitSchema.safeParse(validInput({ idempotencyKey }));
            expect(result.success).toBe(false);
        },
    );

    it("should reject invalid studentId (not CUID)", () => {
        const result = createHomeVisitSchema.safeParse(
            validInput({ studentId: "not-a-cuid" }),
        );
        expect(result.success).toBe(false);
    });

    it("should reject empty studentId", () => {
        const result = createHomeVisitSchema.safeParse(
            validInput({ studentId: "" }),
        );
        expect(result.success).toBe(false);
    });

    it("should reject invalid academicYearId (not CUID)", () => {
        const result = createHomeVisitSchema.safeParse(
            validInput({ academicYearId: "not-a-cuid" }),
        );
        expect(result.success).toBe(false);
    });

    it("should reject empty description", () => {
        const result = createHomeVisitSchema.safeParse(
            validInput({ description: "" }),
        );
        expect(result.success).toBe(false);
    });

    it("should reject description longer than configured limit", () => {
        const result = createHomeVisitSchema.safeParse(
            validInput({
                description: "ก".repeat(
                    INPUT_LIMITS.homeVisit.description + 1,
                ),
            }),
        );
        expect(result.success).toBe(false);
    });

    it("should reject invalid date string", () => {
        const result = createHomeVisitSchema.safeParse(
            validInput({ visitDate: "not-a-date" }),
        );
        expect(result.success).toBe(false);
    });
});

describe("deleteHomeVisitSchema", () => {
    it("should accept valid CUID visitId", () => {
        const result = deleteHomeVisitSchema.safeParse({
            visitId: "cmlxdhmsq003dm6to89zm40sp",
        });
        expect(result.success).toBe(true);
    });

    it("should reject invalid visitId", () => {
        const result = deleteHomeVisitSchema.safeParse({
            visitId: "not-a-cuid",
        });
        expect(result.success).toBe(false);
    });

    it("should reject empty visitId", () => {
        const result = deleteHomeVisitSchema.safeParse({ visitId: "" });
        expect(result.success).toBe(false);
    });
});
