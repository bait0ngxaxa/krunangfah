import type { ParsedStudent } from "@/lib/utils/excel-parser";
import { redactNationalIds } from "@/lib/utils/national-id";
import type { ImportStudentSummary } from "./types";

export function createImportStudentSummary(
    student: ParsedStudent,
    reason?: string,
    sourceStudentId?: string,
): ImportStudentSummary {
    return {
        studentId: redactNationalIds(student.studentId),
        fullName: redactNationalIds(`${student.firstName} ${student.lastName}`),
        class: redactNationalIds(student.class),
        reason,
        ...(sourceStudentId === undefined ? {} : { sourceStudentId: redactNationalIds(sourceStudentId) }),
    };
}

export function formatImportStudentError(student: ParsedStudent, reason: string): string {
    return redactNationalIds(`${student.firstName} ${student.lastName} (${student.studentId}): ${reason}`);
}
