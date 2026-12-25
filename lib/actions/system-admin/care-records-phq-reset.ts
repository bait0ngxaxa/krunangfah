import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import type {
    SystemEditResponse,
    SystemPhqRollbackResult,
} from "./types";
import type { SystemCareRecordDeleteInput } from "@/lib/validations/system-admin.validation";
import { createSystemAdminEditEvent } from "./events";
import type { Actor } from "./mutations";
import {
    PHQ_SELECT,
    type PhqRow,
} from "./care-records-selects";
import { staleCareRecordResponse } from "./care-records-concurrency";
import {
    deleteWorksheetsAndQueueFiles,
    revalidateCommittedReset,
} from "./care-record-file-cleanup";
import { runSerializableTransaction } from "@/lib/utils/serializable-transaction";
import { LATEST_PHQ_ORDER_BY } from "@/lib/utils/phq-result-selection";
import { isLatestPhqResult } from "./care-record-current-policy";

export async function resetSystemPhqResult(
    input: SystemCareRecordDeleteInput,
    actor: Actor,
): Promise<SystemEditResponse<SystemPhqRollbackResult>> {
    const existing = await prisma.phqResult.findUnique({
        where: { id: input.id },
        select: PHQ_SELECT,
    });
    if (!existing) return { success: false, message: "ไม่พบผลคัดกรอง PHQ" };

    const deletedPhqIds = [existing.id];

    const transactionResult = await runSerializableTransaction(async (tx) => {
        const latestPhq = await findLatestPhqForStudent(tx, existing.studentId);
        if (!isLatestPhqResult(latestPhq?.id, existing.id)) {
            return { status: "not-latest" } as const;
        }
        const claim = await tx.phqResult.updateMany({
            where: { id: existing.id, updatedAt: input.expectedUpdatedAt },
            data: { updatedAt: new Date() },
        });
        if (claim.count !== 1) return { status: "stale" } as const;
        await deleteRelatedActivities(tx, deletedPhqIds);
        await logRollbackEvent(tx, existing, input.reason, actor, deletedPhqIds);
        await tx.phqResult.deleteMany({ where: { id: { in: deletedPhqIds } } });
        return { status: "deleted" } as const;
    });
    if (transactionResult.status === "not-latest") {
        return {
            success: false,
            message: "ล้างผล PHQ ได้เฉพาะผลคัดกรองล่าสุดของนักเรียน",
        };
    }
    if (transactionResult.status === "stale") return staleCareRecordResponse();

    await revalidateCommittedReset(existing.student.schoolId, existing.studentId);
    return {
        success: true,
        message: "ล้างผล PHQ เพื่อให้ครูทำใหม่แล้ว",
        updated: { deletedPhqIds },
    };
}

type Tx = Prisma.TransactionClient;

async function findLatestPhqForStudent(
    tx: Tx,
    studentId: string,
): Promise<PhqRow | null> {
    return tx.phqResult.findFirst({
        where: { studentId },
        select: PHQ_SELECT,
        orderBy: LATEST_PHQ_ORDER_BY,
    });
}

async function deleteRelatedActivities(
    tx: Tx,
    phqResultIds: string[],
): Promise<void> {
    await deleteWorksheetsAndQueueFiles(tx, {
        activityProgress: { phqResultId: { in: phqResultIds } },
    });
    await tx.activityProgress.deleteMany({
        where: { phqResultId: { in: phqResultIds } },
    });
}

async function logRollbackEvent(
    tx: Tx,
    phq: PhqRow,
    reason: string,
    actor: Actor,
    deletedPhqIds: string[],
): Promise<void> {
    await createSystemAdminEditEvent({
        tx,
        targetType: "phqResult",
        targetId: phq.id,
        targetLabel: `PHQ รอบ ${phq.assessmentRound}`,
        action: "RESET",
        reason,
        actor,
        changes: [{
            field: "record",
            label: "ล้างผล PHQ เพื่อทำใหม่",
            before: `${phq.totalScore} คะแนน`,
            after: `${deletedPhqIds.length} รายการถูกลบ`,
        }],
    });
}
