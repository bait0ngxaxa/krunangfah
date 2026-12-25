import type { ParsedStudent } from "@/lib/utils/excel-parser";
import {
    archivedImportClassMessage,
    partitionImportClasses,
} from "./import-class-validation";
import {
    findInBatchZeroKeyConflicts,
    formatInBatchConflictReason,
    indexTextIdsByZeroKey,
} from "./import-identity";
import { createImportStudentSummary, formatImportStudentError } from "./import-row-summary";
import type { ImportStudentSummary } from "./types";

export interface ImportEligibility {
    eligibleRows: ParsedStudent[];
    errors: string[];
    failedStudents: ImportStudentSummary[];
    /** Rows left out because of their class, not because of their data. */
    skippedCount: number;
}

function countValues(values: Iterable<string>): Map<string, number> {
    const counts = new Map<string, number>();
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
    return counts;
}

/**
 * Splits a file into rows the import may write and rows it must report.
 * Pure: the import calls it in every transaction attempt with the classes and
 * advisory class that attempt read, so a retry never reuses an older decision.
 */
export function classifyImportRows(
    students: readonly ParsedStudent[],
    schoolClasses: ReadonlyArray<{ name: string; archivedAt?: Date | null }>,
    advisoryClass: string | null,
): ImportEligibility {
    const { validClassSet, archivedClassSet } = partitionImportClasses(schoolClasses);
    const studentIdCounts = countValues(students.map(({ studentId }) => studentId));
    const nationalIdCounts = countValues(
        students.flatMap(({ nationalId }) => (nationalId === null ? [] : [nationalId])),
    );
    const textIdsByZeroKey = indexTextIdsByZeroKey(students);

    const findClassProblem = ({ class: className }: ParsedStudent): string | null => {
        if (!validClassSet.has(className)) {
            return archivedClassSet.has(className)
                ? archivedImportClassMessage(className)
                : "ยังไม่มีห้องเรียนดังกล่าวในระบบ";
        }
        return advisoryClass !== null && className !== advisoryClass
            ? "ไม่ใช่ห้องที่คุณดูแล"
            : null;
    };
    const findDataProblem = (student: ParsedStudent): string | null => {
        if ((studentIdCounts.get(student.studentId) ?? 0) > 1) {
            return "พบรหัสนักเรียนซ้ำในไฟล์นำเข้า";
        }
        if (student.nationalId !== null && (nationalIdCounts.get(student.nationalId) ?? 0) > 1) {
            return "พบเลขบัตรประชาชนซ้ำในไฟล์นำเข้า";
        }
        const conflicts = findInBatchZeroKeyConflicts(student, textIdsByZeroKey);
        return conflicts.length > 0 ? formatInBatchConflictReason(student, conflicts) : null;
    };

    const result: ImportEligibility = {
        eligibleRows: [], errors: [], failedStudents: [], skippedCount: 0,
    };
    for (const student of students) {
        const classProblem = findClassProblem(student);
        if (classProblem !== null) {
            result.failedStudents.push(createImportStudentSummary(student, classProblem));
            result.skippedCount++;
            continue;
        }
        const dataProblem = findDataProblem(student);
        if (dataProblem !== null) {
            result.errors.push(formatImportStudentError(student, dataProblem));
            result.failedStudents.push(createImportStudentSummary(student, dataProblem));
            continue;
        }
        result.eligibleRows.push(student);
    }
    return result;
}
