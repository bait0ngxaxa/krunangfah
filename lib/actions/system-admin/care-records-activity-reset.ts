import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import type {
    SystemActivityRecord,
    SystemEditResponse,
} from "./types";
import type { SystemCareRecordDeleteInput } from "@/lib/validations/system-admin.validation";
import { createSystemAdminEditEvent } from "./events";
import type { Actor } from "./mutations";
import {
    ACTIVITY_SELECT,
    type ActivityRow,
    toActivityRecord,
} from "./care-records-selects";
import { staleCareRecordResponse } from "./care-records-concurrency";
import {
    deleteWorksheetsAndQueueFiles,
    revalidateCommittedReset,
} from "./care-record-file-cleanup";
import {
    canMutatePhqContext,
    LATEST_CARE_RECORD_ONLY_MESSAGE,
} from "./care-record-current-policy";
import { canGenerateActivitiesForAssessmentRound } from "@/lib/actions/activity/constants";
import { runSerializableTransaction } from "@/lib/utils/serializable-transaction";

const ACTIVITY_ROUND_ONLY_MESSAGE =
    "กิจกรรมช่วยเหลือมีได้เฉพาะผลคัดกรองครั้งที่ 1";

export async function resetSystemActivityProgress(
    input: SystemCareRecordDeleteInput,
    actor: Actor,
): Promise<SystemEditResponse<SystemActivityRecord>> {
    const existing = await prisma.activityProgress.findUnique({
        where: { id: input.id },
        select: ACTIVITY_SELECT,
    });
    if (!existing) return { success: false, message: "ไม่พบกิจกรรม" };
    if (!await canMutatePhqContext(existing.studentId, existing.phqResultId)) {
        return { success: false, message: LATEST_CARE_RECORD_ONLY_MESSAGE };
    }
    if (!canGenerateActivitiesForAssessmentRound(existing.phqResult.assessmentRound)) {
        return { success: false, message: ACTIVITY_ROUND_ONLY_MESSAGE };
    }
    if (existing.status !== "completed") {
        return {
            success: false,
            message: "ล้างผลกิจกรรมได้เฉพาะกิจกรรมที่เสร็จแล้ว",
        };
    }

    const transactionResult = await runSerializableTransaction(async (tx) => {
        const remainsCurrent = await canMutatePhqContext(
            existing.studentId,
            existing.phqResultId,
            tx,
        );
        if (!remainsCurrent) return { status: "historical" } as const;

        const row = await resetSelectedActivity(tx, existing, input.expectedUpdatedAt);
        if (!row) return { status: "stale" } as const;
        await deleteWorksheetsAndQueueFiles(tx, {
            activityProgress: {
                studentId: existing.studentId,
                phqResultId: existing.phqResultId,
                activityNumber: { gte: existing.activityNumber },
            },
        });
        await lockLaterActivities(tx, existing);
        await createSystemAdminEditEvent({
            tx,
            targetType: "activityProgress",
            targetId: row.id,
            targetLabel: `กิจกรรมที่ ${row.activityNumber}`,
            action: "RESET",
            reason: input.reason,
            actor,
            changes: [{
                field: "status",
                label: "ถอยสถานะกิจกรรม",
                before: existing.status,
                after: "in_progress",
            }],
        });
        return { status: "updated", updated: row } as const;
    });
    if (transactionResult.status === "historical") {
        return { success: false, message: LATEST_CARE_RECORD_ONLY_MESSAGE };
    }
    if (transactionResult.status === "stale") return staleCareRecordResponse();

    const { updated } = transactionResult;
    await revalidateCommittedReset(updated.student.schoolId, updated.studentId);
    return {
        success: true,
        message: "ล้างผลกิจกรรมและถอยกลับเป็นกำลังดำเนินการแล้ว",
        updated: toActivityRecord(updated),
    };
}

type Tx = Prisma.TransactionClient;

async function lockLaterActivities(tx: Tx, activity: ActivityRow): Promise<void> {
    await tx.activityProgress.updateMany({
        where: {
            studentId: activity.studentId,
            phqResultId: activity.phqResultId,
            activityNumber: { gt: activity.activityNumber },
        },
        data: {
            status: "locked",
            unlockedAt: null,
            scheduledDate: null,
            completedAt: null,
            teacherId: null,
            teacherNotes: null,
            internalProblems: null,
            externalProblems: null,
            problemType: null,
            assessedAt: null,
        },
    });
}

async function resetSelectedActivity(
    tx: Tx,
    activity: ActivityRow,
    expectedUpdatedAt: Date,
): Promise<ActivityRow | null> {
    const write = await tx.activityProgress.updateMany({
        where: { id: activity.id, updatedAt: expectedUpdatedAt },
        data: {
            status: "in_progress",
            unlockedAt: activity.unlockedAt ?? new Date(),
            scheduledDate: null,
            completedAt: null,
            teacherId: null,
            teacherNotes: null,
            internalProblems: null,
            externalProblems: null,
            problemType: null,
            assessedAt: null,
        },
    });
    if (write.count !== 1) return null;
    return tx.activityProgress.findUniqueOrThrow({
        where: { id: activity.id },
        select: ACTIVITY_SELECT,
    });
}
