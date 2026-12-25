import { z } from "zod";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";

export const PROBLEM_TYPES = ["internal", "external"] as const;

// ISO timestamp of the record version shown when editing began. Millisecond
// precision matches the TIMESTAMP(3) column exactly.
const editVersionSchema = z.iso
    .datetime({ precision: 3 })
    .transform((value) => new Date(value));

export const submitAssessmentSchema = z.object({
    activityProgressId: z.string().cuid("Invalid activity progress ID"),
    internalProblems: z
        .string()
        .min(1, "กรุณากรอกปัญหาภายใน")
        .max(INPUT_LIMITS.activity.internalProblems, "ปัญหาภายในยาวเกินไป"),
    externalProblems: z
        .string()
        .min(1, "กรุณากรอกปัญหาภายนอก")
        .max(INPUT_LIMITS.activity.externalProblems, "ปัญหาภายนอกยาวเกินไป"),
    problemType: z.enum(PROBLEM_TYPES),
    expectedUpdatedAt: editVersionSchema,
});

export const scheduleActivitySchema = z.object({
    activityProgressId: z.string().cuid("Invalid activity progress ID"),
    scheduledDate: z.date(),
    teacherId: z.string().cuid("Invalid teacher ID"),
    teacherNotes: z
        .string()
        .max(INPUT_LIMITS.activity.teacherNotes, "บันทึกของครูยาวเกินไป")
        .optional(),
});

export const updateTeacherNotesSchema = z.object({
    activityProgressId: z.string().cuid("Invalid activity progress ID"),
    notes: z
        .string()
        .min(1, "กรุณากรอกบันทึก")
        .max(INPUT_LIMITS.activity.teacherNotes, "บันทึกของครูยาวเกินไป"),
    // The saved notes the teacher started from; null means none existed.
    // No length limit, so older notes always remain editable.
    expectedNotes: z.string().nullable(),
});

export const updateScheduledDateSchema = z.object({
    activityProgressId: z.string().cuid("Invalid activity progress ID"),
    scheduledDate: z.string().refine((s) => !isNaN(Date.parse(s)), "วันที่ไม่ถูกต้อง"),
});

/** True when a request omits or malforms the baseline its edit started from. */
export function hasInvalidEditBaseline(error: z.ZodError): boolean {
    return error.issues.some(
        ({ path }) =>
            path[0] === "expectedUpdatedAt" || path[0] === "expectedNotes",
    );
}

export type SubmitAssessmentInput = z.infer<typeof submitAssessmentSchema>;
export type ScheduleActivityInput = z.infer<typeof scheduleActivitySchema>;
export type UpdateTeacherNotesInput = z.infer<typeof updateTeacherNotesSchema>;
export type UpdateScheduledDateInput = z.infer<typeof updateScheduledDateSchema>;
