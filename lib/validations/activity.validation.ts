import { z } from "zod";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";

export const PROBLEM_TYPES = ["internal", "external"] as const;

// ISO timestamp of the saved value shown when editing began. Millisecond
// precision matches the TIMESTAMP(3) columns exactly.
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
    // The new selection. Both formats reject impossible calendar dates, which
    // Date.parse can silently move into the next month.
    scheduledDate: z.union([z.iso.date(), z.iso.datetime()], "วันที่ไม่ถูกต้อง"),
    // The saved timestamp the teacher started from; null means none existed.
    // Completion can store an upload time, so it is not always midnight.
    expectedScheduledDate: editVersionSchema.nullable(),
});

const EDIT_BASELINE_FIELDS: readonly unknown[] = [
    "expectedUpdatedAt",
    "expectedNotes",
    "expectedScheduledDate",
];

/** True when a request omits or malforms the baseline its edit started from. */
export function hasInvalidEditBaseline(error: z.ZodError): boolean {
    return error.issues.some(({ path }) => EDIT_BASELINE_FIELDS.includes(path[0]));
}

export type SubmitAssessmentInput = z.infer<typeof submitAssessmentSchema>;
export type ScheduleActivityInput = z.infer<typeof scheduleActivitySchema>;
export type UpdateTeacherNotesInput = z.infer<typeof updateTeacherNotesSchema>;
export type UpdateScheduledDateInput = z.infer<typeof updateScheduledDateSchema>;
