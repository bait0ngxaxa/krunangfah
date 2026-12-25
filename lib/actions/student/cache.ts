import { revalidatePath, updateTag } from "next/cache";
import { invalidateEach } from "@/lib/actions/post-commit-revalidation";
import type { GetStudentsOptions } from "./types";

const STUDENTS_TAG = "students";
const STUDENT_DETAIL_TAG = "student-detail";

function getStudentsSchoolTag(schoolId: string): string {
    return `students:school:${schoolId}`;
}

function getStudentDetailItemTag(studentId: string): string {
    return `student-detail:item:${studentId}`;
}

export function getStudentsCacheTags(schoolId?: string): string[] {
    if (!schoolId) {
        return [STUDENTS_TAG];
    }

    return [STUDENTS_TAG, getStudentsSchoolTag(schoolId)];
}

export function getStudentDetailCacheTags(
    schoolId?: string,
    studentId?: string,
): string[] {
    const tags: string[] = [STUDENT_DETAIL_TAG];
    if (schoolId) {
        tags.push(getStudentsSchoolTag(schoolId));
    }
    if (studentId) {
        tags.push(getStudentDetailItemTag(studentId));
    }
    return tags;
}

export function buildStudentsListCacheKey(input: {
    schoolId?: string;
    advisoryClass?: string;
    userRole: string;
    userId: string;
    options: GetStudentsOptions;
}): string[] {
    return [
        "students-list:identifier-omitted",
        `role:${input.userRole}`,
        `school:${input.schoolId ?? "none"}`,
        `advisory:${input.advisoryClass ?? "none"}`,
        `user:${input.userId}`,
        `page:${input.options.page ?? 1}`,
        `limit:${input.options.limit ?? 100}`,
        `class:${input.options.classFilter ?? "all"}`,
    ];
}

export function buildStudentsDashboardCacheKey(input: {
    scopeSchoolId?: string;
    advisoryClass?: string;
    userRole: string;
    userId: string;
}): string[] {
    return [
        "students-dashboard:identifier-omitted",
        `role:${input.userRole}`,
        `school:${input.scopeSchoolId ?? "none"}`,
        `advisory:${input.advisoryClass ?? "none"}`,
        `user:${input.userId}`,
    ];
}

export function buildStudentDetailCacheKey(input: {
    schoolId?: string;
    advisoryClass?: string;
    userRole: string;
    userId: string;
    studentId: string;
}): string[] {
    return [
        "student-detail:identifier-omitted",
        `role:${input.userRole}`,
        `school:${input.schoolId ?? "none"}`,
        `advisory:${input.advisoryClass ?? "none"}`,
        `user:${input.userId}`,
        `student:${input.studentId}`,
    ];
}

export function revalidateStudentsCache(
    schoolId?: string,
    studentId?: string,
): void {
    invalidateEach([
        () => updateTag(STUDENTS_TAG),
        () => updateTag(STUDENT_DETAIL_TAG),
        () => revalidatePath("/students"),
        ...(schoolId ? [() => updateTag(getStudentsSchoolTag(schoolId))] : []),
        ...(studentId
            ? [
                  () => updateTag(getStudentDetailItemTag(studentId)),
                  () => revalidatePath(`/students/${studentId}`),
              ]
            : []),
    ]);
}
