import { describe, it, expect } from "vitest";
import { z } from "zod";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import {
    hasInvalidEditBaseline,
    submitAssessmentSchema,
    scheduleActivitySchema,
    updateTeacherNotesSchema,
    updateScheduledDateSchema,
    PROBLEM_TYPES,
    type SubmitAssessmentInput,
    type ScheduleActivityInput,
    type UpdateTeacherNotesInput,
} from "@/lib/validations/activity.validation";

const VERSION = "2026-06-01T05:00:00.123Z";

describe("submitAssessmentSchema", () => {
    describe("Valid inputs", () => {
        it("should accept valid assessment data with internal problem type", () => {
            const data: z.input<typeof submitAssessmentSchema> = {
                activityProgressId: "clxyz123456789abcdef",
                internalProblems: "ปัญหาภายใน: ความเครียด",
                externalProblems: "ปัญหาภายนอก: ครอบครัว",
                problemType: "internal",
                expectedUpdatedAt: VERSION,
            };
            const result = submitAssessmentSchema.safeParse(data);
            expect(result.success).toBe(true);
        });

        it("should accept valid assessment data with external problem type", () => {
            const data: z.input<typeof submitAssessmentSchema> = {
                activityProgressId: "clxyz123456789abcdef",
                internalProblems: "ความกังวล",
                externalProblems: "ปัญหาเพื่อน",
                problemType: "external",
                expectedUpdatedAt: VERSION,
            };
            const result = submitAssessmentSchema.safeParse(data);
            expect(result.success).toBe(true);
        });
    });

    describe("Invalid activityProgressId", () => {
        it("should reject invalid CUID format", () => {
            const data = {
                activityProgressId: "invalid-id",
                internalProblems: "ปัญหาภายใน",
                externalProblems: "ปัญหาภายนอก",
                problemType: "internal" as const,
                expectedUpdatedAt: VERSION,
            };
            const result = submitAssessmentSchema.safeParse(data);
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error.issues[0].message).toBe(
                    "Invalid activity progress ID",
                );
            }
        });
    });

    describe("Invalid internalProblems", () => {
        it("should reject empty internalProblems", () => {
            const data = {
                activityProgressId: "clxyz123456789abcdef",
                internalProblems: "",
                externalProblems: "ปัญหาภายนอก",
                problemType: "internal" as const,
                expectedUpdatedAt: VERSION,
            };
            const result = submitAssessmentSchema.safeParse(data);
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error.issues[0].message).toBe(
                    "กรุณากรอกปัญหาภายใน",
                );
            }
        });

        it("should reject internalProblems longer than configured limit", () => {
            const data = {
                activityProgressId: "clxyz123456789abcdef",
                internalProblems: "ก".repeat(
                    INPUT_LIMITS.activity.internalProblems + 1,
                ),
                externalProblems: "ปัญหาภายนอก",
                problemType: "internal" as const,
                expectedUpdatedAt: VERSION,
            };
            const result = submitAssessmentSchema.safeParse(data);
            expect(result.success).toBe(false);
        });
    });

    describe("Invalid externalProblems", () => {
        it("should reject empty externalProblems", () => {
            const data = {
                activityProgressId: "clxyz123456789abcdef",
                internalProblems: "ปัญหาภายใน",
                externalProblems: "",
                problemType: "external" as const,
                expectedUpdatedAt: VERSION,
            };
            const result = submitAssessmentSchema.safeParse(data);
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error.issues[0].message).toBe(
                    "กรุณากรอกปัญหาภายนอก",
                );
            }
        });
    });

    describe("Invalid problemType", () => {
        it("should reject invalid problemType", () => {
            const data = {
                activityProgressId: "clxyz123456789abcdef",
                internalProblems: "ปัญหาภายใน",
                externalProblems: "ปัญหาภายนอก",
                problemType: "invalid" as SubmitAssessmentInput["problemType"],
                expectedUpdatedAt: VERSION,
            };
            const result = submitAssessmentSchema.safeParse(data);
            expect(result.success).toBe(false);
        });

        it("should only accept internal or external", () => {
            PROBLEM_TYPES.forEach((type) => {
                const data = {
                    activityProgressId: "clxyz123456789abcdef",
                    internalProblems: "ปัญหาภายใน",
                    externalProblems: "ปัญหาภายนอก",
                    problemType: type,
                    expectedUpdatedAt: VERSION,
                };
                const result = submitAssessmentSchema.safeParse(data);
                expect(result.success).toBe(true);
            });
        });
    });

    it.each([undefined, null, "", "not-a-date", 0, true, "2026-06-01", "2026-06-01T05:00:00Z", "2026-13-01T05:00:00.000Z"])(
        "rejects edit version %s",
        (expectedUpdatedAt) => {
            const result = submitAssessmentSchema.safeParse({
                activityProgressId: "clxyz123456789abcdef",
                internalProblems: "ปัญหาภายใน",
                externalProblems: "ปัญหาภายนอก",
                problemType: "internal",
                expectedUpdatedAt,
            });
            expect(result.success).toBe(false);
            if (!result.success) expect(hasInvalidEditBaseline(result.error)).toBe(true);
        },
    );

    it("preserves the edit version to the millisecond", () => {
        expect(submitAssessmentSchema.parse({
            activityProgressId: "clxyz123456789abcdef",
            internalProblems: "ปัญหาภายใน",
            externalProblems: "ปัญหาภายนอก",
            problemType: "internal",
            expectedUpdatedAt: VERSION,
        }).expectedUpdatedAt.toISOString()).toBe(VERSION);
    });
});

describe("scheduleActivitySchema", () => {
    describe("Valid inputs", () => {
        it("should accept valid schedule data without teacherNotes", () => {
            const data: ScheduleActivityInput = {
                activityProgressId: "clxyz123456789abcdef",
                scheduledDate: new Date("2024-06-01"),
                teacherId: "clteacher123456789abc",
            };
            const result = scheduleActivitySchema.safeParse(data);
            expect(result.success).toBe(true);
        });

        it("should accept valid schedule data with teacherNotes", () => {
            const data: ScheduleActivityInput = {
                activityProgressId: "clxyz123456789abcdef",
                scheduledDate: new Date("2024-06-01"),
                teacherId: "clteacher123456789abc",
                teacherNotes: "บันทึกเพิ่มเติม",
            };
            const result = scheduleActivitySchema.safeParse(data);
            expect(result.success).toBe(true);
        });

        it("should accept empty teacherNotes (optional)", () => {
            const data = {
                activityProgressId: "clxyz123456789abcdef",
                scheduledDate: new Date("2024-06-01"),
                teacherId: "clteacher123456789abc",
                teacherNotes: "",
            };
            const result = scheduleActivitySchema.safeParse(data);
            expect(result.success).toBe(true);
        });
    });

    describe("Invalid activityProgressId", () => {
        it("should reject invalid CUID format", () => {
            const data = {
                activityProgressId: "invalid",
                scheduledDate: new Date(),
                teacherId: "clteacher123456789abc",
            };
            const result = scheduleActivitySchema.safeParse(data);
            expect(result.success).toBe(false);
        });
    });

    describe("Invalid teacherId", () => {
        it("should reject invalid CUID format", () => {
            const data = {
                activityProgressId: "clxyz123456789abcdef",
                scheduledDate: new Date(),
                teacherId: "invalid-teacher-id",
            };
            const result = scheduleActivitySchema.safeParse(data);
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error.issues[0].message).toBe(
                    "Invalid teacher ID",
                );
            }
        });
    });
});

describe("updateTeacherNotesSchema", () => {
    describe("Valid inputs", () => {
        it("should accept valid teacher notes data", () => {
            const data: UpdateTeacherNotesInput = {
                activityProgressId: "clxyz123456789abcdef",
                notes: "บันทึกของครู",
                expectedNotes: null,
            };
            const result = updateTeacherNotesSchema.safeParse(data);
            expect(result.success).toBe(true);
        });
    });

    describe("Invalid activityProgressId", () => {
        it("should reject invalid CUID format", () => {
            const data = {
                activityProgressId: "invalid-id",
                notes: "บันทึก",
                expectedNotes: null,
            };
            const result = updateTeacherNotesSchema.safeParse(data);
            expect(result.success).toBe(false);
        });
    });

    describe("Invalid notes", () => {
        it("should reject empty notes", () => {
            const data = {
                activityProgressId: "clxyz123456789abcdef",
                notes: "",
                expectedNotes: null,
            };
            const result = updateTeacherNotesSchema.safeParse(data);
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error.issues[0].message).toBe("กรุณากรอกบันทึก");
            }
        });

        it("should reject notes longer than configured limit", () => {
            const data = {
                activityProgressId: "clxyz123456789abcdef",
                notes: "ก".repeat(INPUT_LIMITS.activity.teacherNotes + 1),
                expectedNotes: null,
            };
            const result = updateTeacherNotesSchema.safeParse(data);
            expect(result.success).toBe(false);
        });
    });

    it.each([undefined, 1, {}])("rejects notes baseline %s", (expectedNotes) => {
        const result = updateTeacherNotesSchema.safeParse({
            activityProgressId: "clxyz123456789abcdef",
            notes: "บันทึก",
            expectedNotes,
        });
        expect(result.success).toBe(false);
        if (!result.success) expect(hasInvalidEditBaseline(result.error)).toBe(true);
    });
});

describe("updateScheduledDateSchema", () => {
    describe("Valid inputs", () => {
        it("should accept a valid ISO date string", () => {
            const result = updateScheduledDateSchema.safeParse({
                activityProgressId: "clxyz123456789abcdef",
                scheduledDate: "2024-06-01",
                expectedScheduledDate: null,
            });
            expect(result.success).toBe(true);
        });

        it("should accept a valid datetime string", () => {
            const result = updateScheduledDateSchema.safeParse({
                activityProgressId: "clxyz123456789abcdef",
                scheduledDate: "2024-06-01T10:00:00.000Z",
                expectedScheduledDate: "2024-05-01T08:15:30.123Z",
            });
            expect(result.success).toBe(true);
            expect(result.data?.expectedScheduledDate).toEqual(
                new Date("2024-05-01T08:15:30.123Z"),
            );
        });
    });

    describe("Invalid baseline", () => {
        it.each([undefined, "", "2024-06-01", "2024-02-30T00:00:00.000Z", 1, {}])(
            "rejects baseline %s as an outdated client",
            (expectedScheduledDate) => {
                const result = updateScheduledDateSchema.safeParse({
                    activityProgressId: "clxyz123456789abcdef",
                    scheduledDate: "2024-06-01",
                    expectedScheduledDate,
                });
                expect(result.success).toBe(false);
                if (!result.success) expect(hasInvalidEditBaseline(result.error)).toBe(true);
            },
        );
    });

    describe("Invalid scheduledDate", () => {
        it.each(["2024-02-30", "2023-02-29", "2024-13-01", "2024-6-1", "June 1, 2024", "2024-04-31T00:00:00.000Z"])(
            "rejects %s, which is not a real calendar date in ISO form",
            (scheduledDate) => {
                const result = updateScheduledDateSchema.safeParse({
                    activityProgressId: "clxyz123456789abcdef",
                    scheduledDate,
                    expectedScheduledDate: null,
                });
                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues.map(({ message }) => message)).toEqual(["วันที่ไม่ถูกต้อง"]);
                    expect(hasInvalidEditBaseline(result.error)).toBe(false);
                }
            },
        );

        it("should reject an invalid date string", () => {
            const result = updateScheduledDateSchema.safeParse({
                activityProgressId: "clxyz123456789abcdef",
                scheduledDate: "not-a-date",
            });
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error.issues[0].message).toBe("วันที่ไม่ถูกต้อง");
            }
        });

        it("should reject empty string date", () => {
            const result = updateScheduledDateSchema.safeParse({
                activityProgressId: "clxyz123456789abcdef",
                scheduledDate: "",
            });
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error.issues[0].message).toBe("วันที่ไม่ถูกต้อง");
            }
        });
    });

    describe("Invalid activityProgressId", () => {
        it("should reject invalid CUID format", () => {
            const result = updateScheduledDateSchema.safeParse({
                activityProgressId: "invalid-id",
                scheduledDate: "2024-06-01",
            });
            expect(result.success).toBe(false);
        });
    });
});
