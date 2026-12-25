"use server";

import { requireAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { ActivityStatus } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import type { Session } from "next-auth";
import {
    canGenerateActivitiesForAssessmentRound,
    getRequiredWorksheetCount,
} from "./constants";
import type {
    SavedAssessment,
    StaleActivityEdit,
    SubmitAssessmentData,
    SubmitAssessmentResult,
    UpdateScheduledDateResult,
    UpdateTeacherNotesResult,
} from "./types";
import { handleActionError } from "@/lib/actions/error-handler";
import { revalidateAnalyticsCache } from "@/lib/actions/analytics/cache";
import { revalidateCommitted } from "@/lib/actions/post-commit-revalidation";
import { revalidateStudentsCache } from "@/lib/actions/student/cache";
import {
    hasInvalidEditBaseline,
    submitAssessmentSchema,
    updateTeacherNotesSchema,
    updateScheduledDateSchema,
} from "@/lib/validations/activity.validation";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { runSerializableTransaction } from "@/lib/utils/serializable-transaction";
import { LATEST_PHQ_ORDER_BY } from "@/lib/utils/phq-result-selection";
import { canMutatePhqContext } from "@/lib/actions/care-record-current-policy";
import { verifyStudentActivityAccess } from "./access";
import { buildInitialActivityProgressRecords } from "./initial-state";

async function verifyLatestActivityPhqResult(
    studentId: string,
    phqResultId: string,
): Promise<{ allowed: boolean; error?: string }> {
    const latestPhqResult = await prisma.phqResult.findFirst({
        where: { studentId },
        orderBy: LATEST_PHQ_ORDER_BY,
        select: { id: true },
    });

    if (!latestPhqResult) {
        return { allowed: false, error: "ไม่พบผลคัดกรองล่าสุดของนักเรียน" };
    }

    if (latestPhqResult.id !== phqResultId) {
        return {
            allowed: false,
            error: ERROR_MESSAGES.activity.latestOnly,
        };
    }

    return { allowed: true };
}

function getCompletionScheduleDate(
    scheduledDate: Date | null,
    worksheetUploads: { uploadedAt: Date }[],
): Date | null {
    return scheduledDate ?? worksheetUploads[0]?.uploadedAt ?? null;
}

function getMissingWorksheetError(
    requiredCount: number,
    action: string,
): string {
    return `ต้องอัปโหลดใบงานให้ครบ ${requiredCount} ไฟล์ก่อน${action}`;
}

async function unlockNextActivity(
    tx: Prisma.TransactionClient,
    studentId: string,
    phqResultId: string,
    currentActivityNumber: number,
) {
    // Unlock nearest next locked step in same PHQ sequence.
    const nextActivity = await tx.activityProgress.findFirst({
        where: {
            studentId,
            phqResultId,
            activityNumber: { gt: currentActivityNumber },
            status: ActivityStatus.locked,
        },
        orderBy: { activityNumber: "asc" },
    });

    if (nextActivity) {
        await tx.activityProgress.updateMany({
            where: {
                id: nextActivity.id,
                status: ActivityStatus.locked,
            },
            data: {
                status: ActivityStatus.in_progress,
                unlockedAt: new Date(),
            },
        });
    }
}

/** Two writes within one millisecond must still produce distinct versions. */
function nextRecordVersion(current: Date): Date {
    return new Date(Math.max(Date.now(), current.getTime() + 1));
}

function staleEdit<TLatest>(latest: TLatest): StaleActivityEdit<TLatest> {
    return {
        success: false,
        code: "STALE_DATA",
        error: ERROR_MESSAGES.activity.staleData,
        latest,
    };
}

function staleAssessment(
    current: Omit<SavedAssessment, "updatedAt"> & { updatedAt: Date },
): StaleActivityEdit<SavedAssessment> {
    return staleEdit({
        internalProblems: current.internalProblems,
        externalProblems: current.externalProblems,
        problemType: current.problemType,
        updatedAt: current.updatedAt.toISOString(),
    });
}

/**
 * expectedUpdatedAt is the version the teacher opened. Transaction retries
 * reuse it unchanged, so a retry reports a conflict instead of overwriting.
 * Access is checked again on every attempt, before any saved answer is returned.
 */
async function saveTeacherAssessment(
    activityProgressId: string,
    data: SubmitAssessmentData,
    expectedUpdatedAt: Date,
    actor: Pick<Session["user"], "id" | "role">,
): Promise<SubmitAssessmentResult> {
    return runSerializableTransaction(async (tx) => {
        const currentActivity = await tx.activityProgress.findUnique({
            where: { id: activityProgressId },
            select: {
                id: true,
                status: true,
                scheduledDate: true,
                studentId: true,
                phqResultId: true,
                activityNumber: true,
                updatedAt: true,
                internalProblems: true,
                externalProblems: true,
                problemType: true,
                phqResult: { select: { assessmentRound: true } },
                worksheetUploads: {
                    orderBy: { uploadedAt: "desc" },
                    take: 1,
                    select: { uploadedAt: true },
                },
            },
        });

        if (!currentActivity) {
            return { success: false, error: "ไม่พบข้อมูลกิจกรรม" };
        }

        const access = await verifyStudentActivityAccess(
            currentActivity.studentId,
            actor.id,
            actor.role,
            "manage",
            tx,
        );
        if (!access.allowed) {
            return {
                success: false,
                error: access.error || "ไม่มีสิทธิ์เข้าถึง",
            };
        }

        if (
            !canGenerateActivitiesForAssessmentRound(
                currentActivity.phqResult.assessmentRound,
            )
        ) {
            return { success: false, error: ERROR_MESSAGES.activity.roundOneOnly };
        }

        if (
            currentActivity.status !== ActivityStatus.pending_assessment &&
            currentActivity.status !== ActivityStatus.completed
        ) {
            return {
                success: false,
                error: "ไม่สามารถบันทึกแบบประเมินได้ในสถานะปัจจุบัน",
            };
        }

        const expectedState = {
            id: currentActivity.id,
            updatedAt: expectedUpdatedAt,
            status: currentActivity.status,
        };

        if (
            currentActivity.activityNumber !== 1 ||
            currentActivity.status !== ActivityStatus.pending_assessment
        ) {
            const remainsCurrent = await canMutatePhqContext(
                currentActivity.studentId,
                currentActivity.phqResultId,
                tx,
            );
            if (!remainsCurrent) {
                return {
                    success: false,
                    error: ERROR_MESSAGES.activity.latestOnly,
                };
            }

            const edited = await tx.activityProgress.updateMany({
                where: expectedState,
                data: {
                    internalProblems: data.internalProblems,
                    externalProblems: data.externalProblems,
                    problemType: data.problemType,
                    assessedAt: new Date(),
                    updatedAt: nextRecordVersion(currentActivity.updatedAt),
                },
            });
            return edited.count === 1
                ? { success: true }
                : staleAssessment(currentActivity);
        }

        const requiredCount = getRequiredWorksheetCount(
            currentActivity.activityNumber,
        );
        const worksheetCount = await tx.worksheetUpload.count({
            where: { activityProgressId: currentActivity.id },
        });
        if (worksheetCount < requiredCount) {
            return {
                success: false,
                error: getMissingWorksheetError(
                    requiredCount,
                    "บันทึกแบบประเมิน",
                ),
            };
        }

        const remainsCurrent = await canMutatePhqContext(
            currentActivity.studentId,
            currentActivity.phqResultId,
            tx,
        );
        if (!remainsCurrent) {
            return {
                success: false,
                error: ERROR_MESSAGES.activity.latestOnly,
            };
        }

        const completed = await tx.activityProgress.updateMany({
            where: expectedState,
            data: {
                internalProblems: data.internalProblems,
                externalProblems: data.externalProblems,
                problemType: data.problemType,
                assessedAt: new Date(),
                status: ActivityStatus.completed,
                completedAt: new Date(),
                scheduledDate: getCompletionScheduleDate(
                    currentActivity.scheduledDate,
                    currentActivity.worksheetUploads,
                ),
                updatedAt: nextRecordVersion(currentActivity.updatedAt),
            },
        });
        // This is the first write, so a conflict leaves no side effect behind.
        if (completed.count !== 1) return staleAssessment(currentActivity);

        await unlockNextActivity(
            tx,
            currentActivity.studentId,
            currentActivity.phqResultId,
            currentActivity.activityNumber,
        );

        return { success: true };
    });
}

/**
 * Initialize activity progress for a student based on their PHQ result
 * Called automatically when a new PHQ result is created
 */
export async function initializeActivityProgress(
    studentId: string,
    phqResultId: string,
): Promise<{ success: boolean; count?: number; error?: string }> {
    try {
        // Require authenticated server context even when function is imported client-side.
        const session = await requireAuth();

        if (session.user.role === "system_admin") {
            return {
                success: false,
                error: ERROR_MESSAGES.role.systemAdminReadonlyActivity,
            };
        }

        const { allowed, error } = await verifyStudentActivityAccess(
            studentId,
            session.user.id,
            session.user.role,
            "manage",
        );
        if (!allowed) {
            return { success: false, error: error || "ไม่มีสิทธิ์เข้าถึง" };
        }

        return await runSerializableTransaction(async (tx) => {
            const phqResult = await tx.phqResult.findFirst({
                where: { id: phqResultId, studentId },
                select: { assessmentRound: true, riskLevel: true },
            });
            if (!phqResult) {
                return {
                    success: false,
                    error: "ไม่พบผลคัดกรองล่าสุดของนักเรียน",
                };
            }

            const remainsCurrent = await canMutatePhqContext(
                studentId,
                phqResultId,
                tx,
            );
            if (!remainsCurrent) {
                return {
                    success: false,
                    error: ERROR_MESSAGES.activity.latestOnly,
                };
            }

            if (
                !canGenerateActivitiesForAssessmentRound(
                    phqResult.assessmentRound,
                )
            ) {
                return { success: true, count: 0 };
            }

            const records = buildInitialActivityProgressRecords(
                studentId,
                phqResultId,
                phqResult.riskLevel,
            );
            if (records.length === 0) {
                // Red/blue risk groups do not use worksheet activity flow.
                return { success: true, count: 0 };
            }

            await tx.activityProgress.createMany({
                data: records,
                skipDuplicates: true,
            });
            return { success: true, count: records.length };
        });
    } catch (error) {
        return handleActionError({
            context: "Error initializing activity progress:",
            error,
            fallback: {
                success: false,
                error: "เกิดข้อผิดพลาดในการสร้างกิจกรรมเริ่มต้น",
            },
        });
    }
}

/**
 * Submit teacher assessment after viewing worksheets
 */
export async function submitTeacherAssessment(
    activityProgressId: string,
    data: SubmitAssessmentData,
    expectedUpdatedAt: string,
): Promise<SubmitAssessmentResult> {
    try {
        // Validate shape and field constraints before touching DB.
        const parsed = submitAssessmentSchema.safeParse({
            ...data,
            activityProgressId,
            expectedUpdatedAt,
        });
        if (!parsed.success) {
            if (!hasInvalidEditBaseline(parsed.error)) throw parsed.error;
            return {
                success: false,
                error: ERROR_MESSAGES.activity.editBaselineRequired,
            };
        }
        const validated = parsed.data;

        const session = await requireAuth();

        // system_admin is readonly in activity workflow.
        if (session.user.role === "system_admin") {
            return {
                success: false,
                error: ERROR_MESSAGES.role.systemAdminReadonlyActivity,
            };
        }

        const activityProgress = await prisma.activityProgress.findUnique({
            where: { id: validated.activityProgressId },
            select: {
                studentId: true,
                status: true,
                phqResultId: true,
                activityNumber: true,
                phqResult: { select: { assessmentRound: true } },
            },
        });

        if (!activityProgress) {
            return { success: false, error: "ไม่พบข้อมูลกิจกรรม" };
        }

        // Enforce school/class ownership before update.
        const { allowed, error } = await verifyStudentActivityAccess(
            activityProgress.studentId,
            session.user.id,
            session.user.role,
            "manage",
        );

        if (!allowed) {
            return { success: false, error: error || "ไม่มีสิทธิ์เข้าถึง" };
        }

        if (
            !canGenerateActivitiesForAssessmentRound(
                activityProgress.phqResult.assessmentRound,
            )
        ) {
            return { success: false, error: ERROR_MESSAGES.activity.roundOneOnly };
        }

        // Assessment is valid after uploads are submitted (pending_assessment/completed).
        if (
            activityProgress.status !== "pending_assessment" &&
            activityProgress.status !== "completed"
        ) {
            return {
                success: false,
                error: "ไม่สามารถบันทึกแบบประเมินได้ในสถานะปัจจุบัน",
            };
        }

        const latestCheck = await verifyLatestActivityPhqResult(
            activityProgress.studentId,
            activityProgress.phqResultId,
        );
        if (!latestCheck.allowed) {
            return {
                success: false,
                error: latestCheck.error ?? ERROR_MESSAGES.activity.latestOnly,
            };
        }

        return await saveTeacherAssessment(
            validated.activityProgressId,
            validated,
            validated.expectedUpdatedAt,
            session.user,
        );
    } catch (error) {
        return handleActionError({
            context: "Error submitting assessment:",
            error,
            fallback: {
                success: false,
                error: "เกิดข้อผิดพลาดในการบันทึก",
            },
        });
    }
}

async function markPendingTeacherAssessment(
    tx: Prisma.TransactionClient,
    activity: {
        id: string;
        scheduledDate: Date | null;
        worksheetUploads: { uploadedAt: Date }[];
    },
): Promise<void> {
    await tx.activityProgress.update({
        where: { id: activity.id },
        data: {
            status: ActivityStatus.pending_assessment,
            completedAt: null,
            scheduledDate: getCompletionScheduleDate(
                activity.scheduledDate,
                activity.worksheetUploads,
            ),
        },
    });
}

async function completeActivityAndUnlockNext(
    tx: Prisma.TransactionClient,
    activity: {
        id: string;
        scheduledDate: Date | null;
        studentId: string;
        phqResultId: string;
        activityNumber: number;
        worksheetUploads: { uploadedAt: Date }[];
    },
): Promise<void> {
    await tx.activityProgress.update({
        where: { id: activity.id },
        data: {
            status: ActivityStatus.completed,
            completedAt: new Date(),
            scheduledDate: getCompletionScheduleDate(
                activity.scheduledDate,
                activity.worksheetUploads,
            ),
        },
    });

    await unlockNextActivity(
        tx,
        activity.studentId,
        activity.phqResultId,
        activity.activityNumber,
    );
}

/**
 * Confirm activity completion — marks activity as completed and unlocks next
 * Called explicitly when user reviews uploaded worksheets and confirms
 */
export async function confirmActivityComplete(
    activityProgressId: string,
): Promise<{
    success: boolean;
    activityNumber?: number;
    error?: string;
    refreshRequired?: boolean;
}> {
    try {
        const session = await requireAuth();

        if (session.user.role === "system_admin") {
            return {
                success: false,
                error: ERROR_MESSAGES.role.systemAdminReadonlyActivity,
            };
        }

        const activityProgress = await prisma.activityProgress.findUnique({
            where: { id: activityProgressId },
            include: {
                student: { select: { schoolId: true, class: true } },
                phqResult: { select: { assessmentRound: true } },
            },
        });

        if (!activityProgress) {
            return { success: false, error: "ไม่พบข้อมูลกิจกรรม" };
        }

        // Enforce school/class ownership before completion update.
        const { allowed, error } = await verifyStudentActivityAccess(
            activityProgress.studentId,
            session.user.id,
            session.user.role,
            "manage",
        );

        if (!allowed) {
            return { success: false, error: error || "ไม่มีสิทธิ์เข้าถึง" };
        }

        if (
            !canGenerateActivitiesForAssessmentRound(
                activityProgress.phqResult.assessmentRound,
            )
        ) {
            return { success: false, error: ERROR_MESSAGES.activity.roundOneOnly };
        }

        const refreshAnalytics = (): Promise<void> =>
            revalidateCommitted("Activity completion", [
                () => revalidateAnalyticsCache(activityProgress.student.schoolId),
            ]);

        if (activityProgress.status === "completed") {
            await refreshAnalytics();
            return {
                success: true,
                activityNumber: activityProgress.activityNumber,
            };
        }

        const latestCheck = await verifyLatestActivityPhqResult(
            activityProgress.studentId,
            activityProgress.phqResultId,
        );
        if (!latestCheck.allowed) {
            return { success: false, error: latestCheck.error };
        }

        const result = await runSerializableTransaction(async (tx) => {
            const currentActivity = await tx.activityProgress.findUnique({
                where: { id: activityProgressId },
                select: {
                    id: true,
                    status: true,
                    scheduledDate: true,
                    studentId: true,
                    phqResultId: true,
                    activityNumber: true,
                    phqResult: { select: { assessmentRound: true } },
                    assessedAt: true,
                    worksheetUploads: {
                        orderBy: { uploadedAt: "desc" },
                        take: 1,
                        select: { uploadedAt: true },
                    },
                },
            });

            if (!currentActivity) {
                return { success: false, error: "ไม่พบข้อมูลกิจกรรม" };
            }

            const access = await verifyStudentActivityAccess(
                currentActivity.studentId,
                session.user.id,
                session.user.role,
                "manage",
                tx,
            );
            if (!access.allowed) {
                return {
                    success: false,
                    error: access.error || "ไม่มีสิทธิ์เข้าถึง",
                };
            }

            if (
                !canGenerateActivitiesForAssessmentRound(
                    currentActivity.phqResult.assessmentRound,
                )
            ) {
                return {
                    success: false,
                    error: ERROR_MESSAGES.activity.roundOneOnly,
                };
            }

            if (currentActivity.status === ActivityStatus.completed) {
                return {
                    success: true,
                    activityNumber: currentActivity.activityNumber,
                };
            }

            // A stale tab may still show this activity as open after an admin reset relocked it.
            if (currentActivity.status === ActivityStatus.locked) {
                return {
                    success: false,
                    error: ERROR_MESSAGES.activity.notOpen,
                    refreshRequired: true,
                };
            }

            const requiredCount = getRequiredWorksheetCount(
                currentActivity.activityNumber,
            );
            const worksheetCount = await tx.worksheetUpload.count({
                where: { activityProgressId: currentActivity.id },
            });
            if (worksheetCount < requiredCount) {
                return {
                    success: false,
                    error: getMissingWorksheetError(
                        requiredCount,
                        "ยืนยันจบกิจกรรม",
                    ),
                };
            }

            const remainsCurrent = await canMutatePhqContext(
                currentActivity.studentId,
                currentActivity.phqResultId,
                tx,
            );
            if (!remainsCurrent) {
                return {
                    success: false,
                    error: ERROR_MESSAGES.activity.latestOnly,
                };
            }

            if (
                currentActivity.activityNumber === 1 &&
                !currentActivity.assessedAt
            ) {
                await markPendingTeacherAssessment(tx, currentActivity);
                return {
                    success: true,
                    activityNumber: currentActivity.activityNumber,
                };
            }

            await completeActivityAndUnlockNext(tx, currentActivity);

            return {
                success: true,
                activityNumber: currentActivity.activityNumber,
            };
        });

        if (result.success) await refreshAnalytics();

        return result;
    } catch (error) {
        return handleActionError({
            context: "Error confirming activity completion:",
            error,
            fallback: { success: false, error: "เกิดข้อผิดพลาด" },
        });
    }
}

/**
 * Update teacher notes for an activity.
 *
 * expectedNotes is the saved text the teacher started from. Comparing this
 * field instead of the row version lets a teacher upload worksheets or
 * reschedule while a notes draft is open without a false conflict.
 *
 * Notes alone cannot reveal an admin reset: a relocked activity may still have
 * the same empty notes. The status is therefore checked and written against too.
 */
export async function updateTeacherNotes(
    activityProgressId: string,
    notes: string,
    expectedNotes: string | null,
): Promise<UpdateTeacherNotesResult> {
    try {
        // Validate shape and constraints before DB access.
        const parsed = updateTeacherNotesSchema.safeParse({
            activityProgressId,
            notes,
            expectedNotes,
        });
        if (!parsed.success) {
            if (!hasInvalidEditBaseline(parsed.error)) throw parsed.error;
            return {
                success: false,
                error: ERROR_MESSAGES.activity.editBaselineRequired,
            };
        }
        const validated = parsed.data;

        const session = await requireAuth();

        // system_admin is readonly in activity workflow.
        if (session.user.role === "system_admin") {
            return {
                success: false,
                error: ERROR_MESSAGES.role.systemAdminReadonlyActivity,
            };
        }

        const activityProgress = await prisma.activityProgress.findUnique({
            where: { id: validated.activityProgressId },
            select: {
                studentId: true,
                teacherId: true,
                phqResultId: true,
                phqResult: { select: { assessmentRound: true } },
            },
        });

        if (!activityProgress) {
            return { success: false, error: "ไม่พบข้อมูลกิจกรรม" };
        }

        // Enforce school/class ownership before update.
        const { allowed, error } = await verifyStudentActivityAccess(
            activityProgress.studentId,
            session.user.id,
            session.user.role,
            "manage",
        );

        if (!allowed) {
            return { success: false, error: error || "ไม่มีสิทธิ์เข้าถึง" };
        }

        if (
            !canGenerateActivitiesForAssessmentRound(
                activityProgress.phqResult.assessmentRound,
            )
        ) {
            return { success: false, error: ERROR_MESSAGES.activity.roundOneOnly };
        }

        const latestCheck = await verifyLatestActivityPhqResult(
            activityProgress.studentId,
            activityProgress.phqResultId,
        );
        if (!latestCheck.allowed) {
            return {
                success: false,
                error: latestCheck.error ?? ERROR_MESSAGES.activity.latestOnly,
            };
        }

        return await runSerializableTransaction<UpdateTeacherNotesResult>(async (tx) => {
            const currentActivity = await tx.activityProgress.findUnique({
                where: { id: validated.activityProgressId },
                select: {
                    studentId: true,
                    teacherId: true,
                    status: true,
                    teacherNotes: true,
                    updatedAt: true,
                    phqResultId: true,
                    phqResult: { select: { assessmentRound: true } },
                },
            });
            if (!currentActivity) {
                return { success: false, error: "ไม่พบข้อมูลกิจกรรม" };
            }

            const access = await verifyStudentActivityAccess(
                currentActivity.studentId,
                session.user.id,
                session.user.role,
                "manage",
                tx,
            );
            if (!access.allowed) {
                return {
                    success: false,
                    error: access.error || "ไม่มีสิทธิ์เข้าถึง",
                };
            }

            if (
                !canGenerateActivitiesForAssessmentRound(
                    currentActivity.phqResult.assessmentRound,
                )
            ) {
                return { success: false, error: ERROR_MESSAGES.activity.roundOneOnly };
            }

            if (currentActivity.status === ActivityStatus.locked) {
                return {
                    success: false,
                    error: ERROR_MESSAGES.activity.notOpen,
                    refreshRequired: true,
                };
            }

            const remainsCurrent = await canMutatePhqContext(
                currentActivity.studentId,
                currentActivity.phqResultId,
                tx,
            );
            if (!remainsCurrent) {
                return {
                    success: false,
                    error: ERROR_MESSAGES.activity.latestOnly,
                };
            }

            const [updated] = await tx.activityProgress.updateManyAndReturn({
                where: {
                    id: validated.activityProgressId,
                    status: { not: ActivityStatus.locked },
                    teacherNotes: validated.expectedNotes,
                },
                data: {
                    teacherNotes: validated.notes,
                    teacherId: currentActivity.teacherId || session.user.id,
                    updatedAt: nextRecordVersion(currentActivity.updatedAt),
                },
            });

            return updated
                ? { success: true, data: updated }
                : staleEdit({ teacherNotes: currentActivity.teacherNotes });
        });
    } catch (error) {
        return handleActionError({
            context: "Error updating teacher notes:",
            error,
            fallback: {
                success: false,
                error: "เกิดข้อผิดพลาดในการแก้ไข",
            },
        });
    }
}

function getScheduleBlockedError(status: ActivityStatus): string | null {
    if (status === ActivityStatus.locked) {
        return "ไม่สามารถนัดหมายกิจกรรมที่ยังล็อคอยู่";
    }
    if (status === ActivityStatus.completed) {
        return "ไม่สามารถแก้ไขวันนัดหมายของกิจกรรมที่จบแล้ว";
    }
    return null;
}

/**
 * Compares only the scheduled date, so a notes edit made meanwhile is not a
 * conflict. Transaction retries reuse the teacher's baseline unchanged, and
 * access is checked again on every attempt before the saved date is returned.
 */
async function saveScheduledDate(
    activityProgressId: string,
    scheduledDate: Date,
    expectedScheduledDate: Date | null,
    actor: Pick<Session["user"], "id" | "role">,
): Promise<UpdateScheduledDateResult> {
    return runSerializableTransaction<UpdateScheduledDateResult>(async (tx) => {
        const current = await tx.activityProgress.findUnique({
            where: { id: activityProgressId },
            select: {
                studentId: true,
                status: true,
                scheduledDate: true,
                updatedAt: true,
                phqResultId: true,
                phqResult: { select: { assessmentRound: true } },
            },
        });
        if (!current) return { success: false, error: "ไม่พบข้อมูลกิจกรรม" };

        const access = await verifyStudentActivityAccess(
            current.studentId,
            actor.id,
            actor.role,
            "manage",
            tx,
        );
        if (!access.allowed) {
            return { success: false, error: access.error || "ไม่มีสิทธิ์เข้าถึง" };
        }
        if (!canGenerateActivitiesForAssessmentRound(current.phqResult.assessmentRound)) {
            return { success: false, error: ERROR_MESSAGES.activity.roundOneOnly };
        }
        const blockedError = getScheduleBlockedError(current.status);
        if (blockedError) {
            return { success: false, error: blockedError, refreshRequired: true };
        }
        if (!(await canMutatePhqContext(current.studentId, current.phqResultId, tx))) {
            return { success: false, error: ERROR_MESSAGES.activity.latestOnly };
        }

        const updated = await tx.activityProgress.updateMany({
            where: {
                id: activityProgressId,
                scheduledDate: expectedScheduledDate,
                status: { notIn: [ActivityStatus.locked, ActivityStatus.completed] },
            },
            data: {
                scheduledDate,
                updatedAt: nextRecordVersion(current.updatedAt),
            },
        });
        return updated.count === 1
            ? { success: true }
            : staleEdit({ scheduledDate: current.scheduledDate?.toISOString() ?? null });
    });
}

/**
 * Update activity scheduled date without requiring teacher notes payload.
 *
 * expectedScheduledDate is the saved timestamp the teacher started from, or
 * null when no date was set.
 */
export async function updateScheduledDate(
    activityProgressId: string,
    scheduledDate: string,
    expectedScheduledDate: string | null,
): Promise<UpdateScheduledDateResult> {
    try {
        const parsed = updateScheduledDateSchema.safeParse({
            activityProgressId,
            scheduledDate,
            expectedScheduledDate,
        });
        if (!parsed.success) {
            if (!hasInvalidEditBaseline(parsed.error)) throw parsed.error;
            return {
                success: false,
                error: ERROR_MESSAGES.activity.editBaselineRequired,
            };
        }
        const validated = parsed.data;

        const session = await requireAuth();

        // system_admin is readonly in activity workflow.
        if (session.user.role === "system_admin") {
            return {
                success: false,
                error: ERROR_MESSAGES.role.systemAdminReadonlyActivity,
            };
        }

        const activityProgress = await prisma.activityProgress.findUnique({
            where: { id: validated.activityProgressId },
            select: {
                studentId: true,
                status: true,
                phqResultId: true,
                phqResult: { select: { assessmentRound: true } },
            },
        });

        if (!activityProgress) {
            return { success: false, error: "ไม่พบข้อมูลกิจกรรม" };
        }

        const { allowed, error } = await verifyStudentActivityAccess(
            activityProgress.studentId,
            session.user.id,
            session.user.role,
            "manage",
        );

        if (!allowed) {
            return { success: false, error: error || "ไม่มีสิทธิ์เข้าถึง" };
        }

        if (
            !canGenerateActivitiesForAssessmentRound(
                activityProgress.phqResult.assessmentRound,
            )
        ) {
            return { success: false, error: ERROR_MESSAGES.activity.roundOneOnly };
        }

        const blockedError = getScheduleBlockedError(activityProgress.status);
        if (blockedError) {
            return { success: false, error: blockedError, refreshRequired: true };
        }

        const latestCheck = await verifyLatestActivityPhqResult(
            activityProgress.studentId,
            activityProgress.phqResultId,
        );
        if (!latestCheck.allowed) {
            return {
                success: false,
                error: latestCheck.error ?? ERROR_MESSAGES.activity.latestOnly,
            };
        }

        const result = await saveScheduledDate(
            validated.activityProgressId,
            new Date(validated.scheduledDate),
            validated.expectedScheduledDate,
            session.user,
        );

        if (result.success) {
            await revalidateCommitted("Scheduled date update", [
                () => revalidateStudentsCache(undefined, activityProgress.studentId),
            ]);
        }

        return result;
    } catch (error) {
        return handleActionError({
            context: "Error updating scheduled date:",
            error,
            fallback: {
                success: false,
                error: "เกิดข้อผิดพลาดในการบันทึกวันนัดหมาย",
            },
        });
    }
}
