import type { Prisma } from "@prisma/client";
import { normalizeClassName } from "@/lib/utils/class-normalizer";
import type { ImportScope } from "./import-guard";

/**
 * Kept beside a completed result in Redis and never sent to the client. It
 * holds only the IDs of the screenings that decided the result.
 */
export interface ImportReplayEvidence {
    version: 2;
    /** Written by the import. */
    createdPhqResultIds: string[];
    /** Stored earlier; each made the import skip a row that it would otherwise write. */
    existingPhqResultIds: string[];
}

export function createImportReplayEvidence(
    createdPhqResultIds: Iterable<string>,
    existingPhqResultIds: Iterable<string>,
): ImportReplayEvidence {
    return {
        version: 2,
        createdPhqResultIds: [...new Set(createdPhqResultIds)],
        existingPhqResultIds: [...new Set(existingPhqResultIds)],
    };
}

function isIdList(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((id) => typeof id === "string");
}

/** Version 1 is refused: it did not say which existing screenings caused a skip. */
function isImportReplayEvidence(value: unknown): value is ImportReplayEvidence {
    if (typeof value !== "object" || value === null) return false;
    const { version, createdPhqResultIds, existingPhqResultIds } = value as Record<string, unknown>;
    return (
        version === 2 &&
        isIdList(createdPhqResultIds) &&
        createdPhqResultIds.length > 0 &&
        isIdList(existingPhqResultIds)
    );
}

/**
 * True only if every screening that decided the stored result still exists in
 * this import's scope. That includes the ones that made it skip a row: once
 * such a screening is reset, the same file would import that row. IDs are compared, not counts, so a screening that was reset
 * and entered again does not vouch for the old result. A result without usable
 * evidence (from an earlier release) cannot be verified and is not replayed.
 */
export async function isImportReplayCurrent(
    client: Pick<Prisma.TransactionClient, "phqResult">,
    evidence: unknown,
    target: { scope: ImportScope; academicYearId: string; assessmentRound: number },
): Promise<boolean> {
    if (!isImportReplayEvidence(evidence)) return false;
    const { scope, academicYearId, assessmentRound } = target;
    const expectedIds = new Set([...evidence.createdPhqResultIds, ...evidence.existingPhqResultIds]);
    const stored = await client.phqResult.findMany({
        where: {
            id: { in: [...expectedIds] },
            academicYearId,
            assessmentRound,
            student: { schoolId: scope.schoolId },
        },
        select: { student: { select: { class: true } } },
    });
    return (
        stored.length === expectedIds.size &&
        (scope.advisoryClass === null ||
            stored.every(({ student }) => normalizeClassName(student.class) === scope.advisoryClass))
    );
}
