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
    /** A room count was typed but is not 1..MAX_BULK_ROOMS; nothing previews. */
    roomCountInvalid: boolean;
}

export const ROOM_COUNT_RANGE_MESSAGE = `จำนวนทับต้องเป็น 1–${MAX_BULK_ROOMS}`;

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

/**
 * Parses the room count exactly like planBulkAdd, so the preview never
 * promises rooms that the click would then reject.
 */
export function previewBulkAdd(
    grade: string,
    roomCount: string,
    existingNames: ReadonlySet<string>,
    archivedNames: ReadonlySet<string>,
): BulkAddPreview {
    const preview: BulkAddPreview = {
        newNames: [],
        existing: [],
        restore: [],
        roomCountInvalid: false,
    };
    if (roomCount.trim() === "") return preview;
    const rooms = parseStudentCount(roomCount, MAX_BULK_ROOMS);
    if (rooms === null) return { ...preview, roomCountInvalid: true };
    if (!grade.trim()) return preview;

    const names = buildBulkClassNames(grade, rooms);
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

export interface SucceededNames {
    added: string[];
    restored: string[];
}

/**
 * The server restores an archived class under the same name, so the archived
 * set taken when the batch started tells a restore apart from a new class.
 */
export function splitRestoredNames(
    names: ReadonlyArray<string>,
    archivedAtStart: ReadonlySet<string>,
): SucceededNames {
    return {
        added: names.filter((name) => !archivedAtStart.has(name)),
        restored: names.filter((name) => archivedAtStart.has(name)),
    };
}
