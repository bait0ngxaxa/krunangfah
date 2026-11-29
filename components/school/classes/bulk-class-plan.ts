import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import { normalizeClassName } from "@/lib/utils/class-normalizer";
import {
    formatStudentCountRange,
    parseStudentCount,
} from "@/lib/utils/school-class-count";
import type {
    ClassActionResponse,
    SchoolClassItem,
} from "@/types/school-setup.types";
import { classActionFailure } from "./class-action-client";
import type { BulkAddFailure } from "./types";

export const MAX_BULK_ROOMS = 20;
export const ADD_FAILURE = "เพิ่มห้องเรียนไม่สำเร็จ";

export interface BulkAddInput {
    grade: string;
    roomCount: string;
    studentCount: string;
    existingNames: ReadonlySet<string>;
}

export type BulkAddPlan =
    | { ok: false; message: string }
    | {
          ok: true;
          toAdd: string[];
          existing: string[];
          studentCount: number;
      };

/** What adding a normalized name will do: create, skip, or restore. */
export type ClassNameStatus = "new" | "existing" | "restore";

export interface BulkAddPreview {
    newNames: string[];
    existing: string[];
    restore: string[];
}

export interface BulkBatchOutcome {
    added: SchoolClassItem[];
    failed: BulkAddFailure[];
}

/** Room names in the order they are created, e.g. ม.3/1 … ม.3/5. */
export function buildBulkClassNames(grade: string, roomCount: number): string[] {
    const normalizedGrade = normalizeClassName(grade.trim());
    return Array.from(
        { length: roomCount },
        (_, i) => `${normalizedGrade}/${i + 1}`,
    );
}

export function classifyClassName(
    normalizedName: string,
    existingNames: ReadonlySet<string>,
    archivedNames: ReadonlySet<string>,
): ClassNameStatus {
    if (existingNames.has(normalizedName)) return "existing";
    return archivedNames.has(normalizedName) ? "restore" : "new";
}

/** Names from incomplete input preview nothing; the cap matches the plan. */
export function previewBulkAdd(
    grade: string,
    roomCount: string,
    existingNames: ReadonlySet<string>,
    archivedNames: ReadonlySet<string>,
): BulkAddPreview {
    const preview: BulkAddPreview = { newNames: [], existing: [], restore: [] };
    const parsed = parseInt(roomCount, 10);
    if (!grade.trim() || isNaN(parsed) || parsed < 1) return preview;

    const names = buildBulkClassNames(grade, Math.min(parsed, MAX_BULK_ROOMS));
    for (const name of names) {
        const status = classifyClassName(name, existingNames, archivedNames);
        if (status === "existing") preview.existing.push(name);
        else if (status === "restore") preview.restore.push(name);
        else preview.newNames.push(name);
    }
    return preview;
}

export function planBulkAdd(input: BulkAddInput): BulkAddPlan {
    const grade = normalizeClassName(input.grade.trim());
    const roomCount = parseStudentCount(input.roomCount, MAX_BULK_ROOMS);
    if (!grade || roomCount === null) {
        return {
            ok: false,
            message: `กรุณากรอกระดับชั้นและจำนวนทับที่ถูกต้อง (1-${MAX_BULK_ROOMS})`,
        };
    }

    const max = INPUT_LIMITS.school.classStudentCount;
    const studentCount = parseStudentCount(input.studentCount, max);
    if (studentCount === null) {
        return {
            ok: false,
            message: `จำนวนนักเรียนต่อห้อง${formatStudentCountRange(max)}`,
        };
    }

    const names = buildBulkClassNames(grade, roomCount);
    return {
        ok: true,
        toAdd: names.filter((name) => !input.existingNames.has(name)),
        existing: names.filter((name) => input.existingNames.has(name)),
        studentCount,
    };
}

export interface BulkAddAttempt {
    name: string;
    response: ClassActionResponse;
}

export function partitionBulkResponses(
    attempts: ReadonlyArray<BulkAddAttempt>,
): BulkBatchOutcome {
    const added: SchoolClassItem[] = [];
    const failed: BulkAddFailure[] = [];
    for (const { name, response } of attempts) {
        if (response.success && response.data) {
            added.push(response.data);
            continue;
        }
        failed.push({ name, message: classActionFailure(response, ADD_FAILURE) });
    }
    return { added, failed };
}
