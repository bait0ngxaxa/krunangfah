import type { Prisma } from "@prisma/client";
import { normalizeClassName } from "@/lib/utils/class-normalizer";
import type { ImportScope } from "./import-guard";

/**
 * Kept beside a completed result in Redis and never sent to the client. It
 * holds only the IDs of the screenings the import committed.
 */
export interface ImportReplayEvidence {
    version: 1;
    phqResultIds: string[];
}

export function createImportReplayEvidence(
    phqResultIds: readonly string[],
): ImportReplayEvidence {
    return { version: 1, phqResultIds: [...phqResultIds] };
}

function isImportReplayEvidence(value: unknown): value is ImportReplayEvidence {
    if (typeof value !== "object" || value === null) return false;
    const { version, phqResultIds } = value as Record<string, unknown>;
    return (
        version === 1 &&
        Array.isArray(phqResultIds) &&
        phqResultIds.length > 0 &&
        phqResultIds.every((id) => typeof id === "string")
    );
}

/**
 * True only if every screening the stored result reports still exists in this
 * import's scope. IDs are compared, not counts, so a screening that was reset
 * and entered again does not vouch for the old result. A result without
 * evidence (from an earlier release) cannot be verified and is not replayed.
 */
export async function isImportReplayCurrent(
    client: Pick<Prisma.TransactionClient, "phqResult">,
    evidence: unknown,
    target: { scope: ImportScope; academicYearId: string; assessmentRound: number },
): Promise<boolean> {
    if (!isImportReplayEvidence(evidence)) return false;
    const { scope, academicYearId, assessmentRound } = target;
    const expectedIds = new Set(evidence.phqResultIds);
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
