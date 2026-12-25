import type { Prisma, UserRole } from "@prisma/client";
import { normalizeClassName } from "@/lib/utils/class-normalizer";
import { compareClassLockOrder } from "./student-class-count";

export const IMPORT_SCOPE_CHANGED_MESSAGE =
    "สิทธิ์หรือห้องที่คุณดูแลมีการเปลี่ยนแปลง กรุณารีเฟรชหน้าแล้วลองใหม่";
export const IMPORT_CLASSES_CHANGED_MESSAGE =
    "ข้อมูลห้องเรียนมีการเปลี่ยนแปลง กรุณาลองใหม่อีกครั้ง";

/** What the idempotency claim was acquired for. */
export interface ImportScope {
    userId: string;
    role: UserRole;
    schoolId: string;
    /** Normalized advisory class; null for roles that import every class. */
    advisoryClass: string | null;
}

/**
 * True while the stored actor still has the scope this import started with.
 * A changed scope ends the import; it never continues under the new one.
 */
export async function isImportScopeCurrent(
    client: Pick<Prisma.TransactionClient, "user">,
    scope: ImportScope,
): Promise<boolean> {
    const actor = await client.user.findUnique({
        where: { id: scope.userId },
        select: {
            role: true,
            deletedAt: true,
            schoolId: true,
            school: { select: { disabledAt: true } },
            teacher: { select: { advisoryClass: true } },
        },
    });
    if (!actor || actor.deletedAt || actor.school?.disabledAt) return false;
    if (actor.role !== scope.role || actor.schoolId !== scope.schoolId) return false;
    return (
        scope.advisoryClass === null ||
        normalizeClassName(actor.teacher?.advisoryClass ?? "") === scope.advisoryClass
    );
}

export interface ImportClass {
    id: string;
    name: string;
    archivedAt: Date | null;
    /** The target term's row, which holds the coverage denominator. */
    terms: { id: string }[];
}

export async function loadImportClasses(
    tx: Prisma.TransactionClient,
    schoolId: string,
    academicYearId: string,
): Promise<ImportClass[]> {
    return tx.schoolClass.findMany({
        where: { schoolId },
        select: {
            id: true,
            name: true,
            archivedAt: true,
            terms: { where: { academicYearId }, select: { id: true } },
        },
    });
}

/** Active classes that the given (normalized) class names refer to. */
export function selectTargetClasses(
    classes: readonly ImportClass[],
    classNames: Iterable<string>,
): ImportClass[] {
    const names = new Set(classNames);
    return classes.filter(
        ({ name, archivedAt }) => archivedAt === null && names.has(normalizeClassName(name)),
    );
}

/**
 * Holds the rows this import depends on until it commits. Every decision was
 * made on the transaction's snapshot. If one of these rows changed after that
 * snapshot, PostgreSQL raises 40001 here and the caller retries from scratch.
 *
 * Order: students, then classes by name. Status changes and class moves lock in
 * this order too (applyStudentClassCountAdjustments), so they cannot deadlock
 * with an import. FOR SHARE blocks class removal, which updates the class row
 * before counting its students, but lets imports into one class run together.
 */
export async function lockImportTargets(
    tx: Prisma.TransactionClient,
    studentIds: readonly string[],
    classes: readonly ImportClass[],
): Promise<void> {
    if (studentIds.length > 0) {
        await tx.$queryRaw`
            SELECT id FROM students WHERE id = ANY(${[...studentIds]}::text[])
            ORDER BY id FOR NO KEY UPDATE
        `;
    }
    if (classes.length === 0) return;
    const classIds = [...classes]
        .sort((left, right) => compareClassLockOrder(left.name, right.name))
        .map(({ id }) => id);
    await tx.$queryRaw`
        SELECT c.id FROM unnest(${classIds}::text[]) WITH ORDINALITY AS target(id, position)
        JOIN school_classes AS c ON c.id = target.id
        ORDER BY target.position FOR SHARE OF c
    `;
}
