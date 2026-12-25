/**
 * Server Actions for Home Visits
 * การจัดการบันทึกการเยี่ยมบ้านนักเรียน
 *
 * Access control:
 * - system_admin: ดูได้ทุกนักเรียน (readonly)
 * - school_admin: ดูได้ทุกนักเรียนในโรงเรียน
 * - class_teacher: ดูได้เฉพาะนักเรียนในห้องที่ดูแล
 */

"use server";

import { randomInt } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { requireAuth } from "@/lib/auth/session";
import { revalidatePath } from "next/cache";
import {
    HOME_VISIT_REQUEST_KEY_ERROR_MESSAGE,
    createHomeVisitSchema,
    deleteHomeVisitSchema,
    type CreateHomeVisitInput,
} from "@/lib/validations/home-visit.validation";
import { logError } from "@/lib/utils/logging";
import { handleActionError } from "./error-handler";
import { revalidateCommitted } from "./post-commit-revalidation";
import { handleQueryError } from "./error-handler";
import { queryEmpty, querySuccess, type QueryResult } from "./query-result";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { verifyStudentAccessForUser } from "@/lib/security/student-access";
import { authorizeStudentCareChange } from "@/lib/security/student-care-access";
import { runSerializableTransaction } from "@/lib/utils/serializable-transaction";
import type { OffsetPagination } from "@/types/pagination.types";
import type { AcademicYearDateRange } from "@/lib/utils/student-detail-filters";
import {
    canMutateAcademicYearContext,
    LATEST_CARE_RECORD_ONLY_MESSAGE,
} from "@/lib/actions/care-record-current-policy";
import {
    createOrReplayHomeVisit,
    isRetryableHomeVisitCreateError,
    type CreateHomeVisitResult,
} from "@/lib/actions/home-visit-creation";

const MAX_CREATE_ATTEMPTS = 5;
const HOME_VISIT_CREATE_ERROR_MESSAGE = "เกิดข้อผิดพลาดในการบันทึกข้อมูล";
const HOME_VISIT_NOT_FOUND_MESSAGE = "ไม่พบข้อมูลที่ต้องการลบ";
const DEFAULT_HOME_VISIT_PAGE_SIZE = 5;
const MAX_HOME_VISIT_PAGE_SIZE = 50;

export interface HomeVisitPhotoData {
    id: string;
    fileName: string;
    fileUrl: string;
    fileType: string;
    fileSize: number;
}

export interface HomeVisitData {
    id: string;
    visitNumber: number;
    visitDate: Date;
    description: string;
    nextScheduledDate: Date | null;
    teacherName: string;
    teacherRole: string;
    photos: HomeVisitPhotoData[];
    createdAt: Date;
}

export interface HomeVisitListResponse {
    visits: HomeVisitData[];
    pagination: OffsetPagination;
}

function normalizePaginationParams(
    page?: number,
    pageSize?: number,
): { page: number; pageSize: number } {
    const safePage =
        typeof page === "number" && Number.isInteger(page) && page > 0 ? page : 1;
    const safePageSize =
        typeof pageSize === "number" &&
        Number.isInteger(pageSize) &&
        pageSize > 0 &&
        pageSize <= MAX_HOME_VISIT_PAGE_SIZE
            ? pageSize
            : DEFAULT_HOME_VISIT_PAGE_SIZE;

    return { page: safePage, pageSize: safePageSize };
}

interface SoftDeleteHomeVisitInput {
    visitId: string;
    deletedById: string;
}

type SoftDeleteHomeVisitResult =
    | { deleted: true; studentId: string }
    | { deleted: false; message: string };

async function softDeleteHomeVisitAndEnqueueFiles(
    input: SoftDeleteHomeVisitInput,
): Promise<SoftDeleteHomeVisitResult> {
    return runSerializableTransaction(async (tx) => {
        const visitWithPhotos = await tx.homeVisit.findUnique({
            where: { id: input.visitId, deletedAt: null },
            select: {
                studentId: true,
                academicYearId: true,
                photos: { select: { fileUrl: true } },
            },
        });
        if (!visitWithPhotos) {
            return { deleted: false, message: HOME_VISIT_NOT_FOUND_MESSAGE };
        }

        // The caller's check may be outdated by now, so every attempt repeats it.
        const access = await authorizeStudentCareChange(
            tx,
            visitWithPhotos.studentId,
            input.deletedById,
        );
        if (!access.allowed) return { deleted: false, message: access.message };

        const isCurrentContext = await canMutateAcademicYearContext(
            visitWithPhotos.studentId,
            visitWithPhotos.academicYearId,
            tx,
        );
        if (!isCurrentContext) {
            return { deleted: false, message: LATEST_CARE_RECORD_ONLY_MESSAGE };
        }

        await tx.homeVisit.update({
            where: { id: input.visitId },
            data: {
                deletedAt: new Date(),
                deletedById: input.deletedById,
                deleteReason: "ผู้ใช้ลบบันทึกเยี่ยมบ้าน",
            },
        });
        if (visitWithPhotos.photos.length > 0) {
            await tx.fileDeletionOutbox.createMany({
                data: visitWithPhotos.photos.map((photo) => ({
                    fileUrl: photo.fileUrl,
                })),
                skipDuplicates: true,
            });
        }

        return { deleted: true, studentId: visitWithPhotos.studentId };
    });
}

function buildAcademicYearRecordFilter(
    academicYearId?: string,
    dateRange?: AcademicYearDateRange,
): Prisma.HomeVisitWhereInput {
    if (academicYearId && dateRange) {
        return {
            OR: [
                { academicYearId },
                {
                    academicYearId: null,
                    visitDate: {
                        gte: dateRange.startDate,
                        lte: dateRange.endDate,
                    },
                },
            ],
        };
    }

    if (academicYearId) {
        return { academicYearId };
    }

    if (dateRange) {
        return {
            visitDate: {
                gte: dateRange.startDate,
                lte: dateRange.endDate,
            },
        };
    }

    return {};
}

/**
 * Get all home visits for a student
 */
export async function getHomeVisits(
    studentId: string,
    options?: {
        page?: number;
        pageSize?: number;
        academicYearId?: string;
        dateRange?: AcademicYearDateRange;
    },
): Promise<QueryResult<HomeVisitListResponse>> {
    const { page: requestedPage, pageSize } = normalizePaginationParams(
        options?.page,
        options?.pageSize,
    );

    try {
        const session = await requireAuth();
        const { allowed, error } = await verifyStudentAccessForUser({
            studentId,
            userId: session.user.id,
            userRole: session.user.role,
        });

        if (!allowed) {
            logError("Access denied:", error);
            return { status: "forbidden" };
        }

        const whereClause: Prisma.HomeVisitWhereInput = {
            studentId,
            deletedAt: null,
            ...buildAcademicYearRecordFilter(
                options?.academicYearId,
                options?.dateRange,
            ),
        };
        const total = await prisma.homeVisit.count({
            where: whereClause,
        });
        const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
        const page = totalPages === 0 ? 1 : Math.min(requestedPage, totalPages);

        const visits =
            total === 0
                ? []
                : await prisma.homeVisit.findMany({
                      where: whereClause,
                      orderBy: { visitNumber: "desc" },
                      skip: (page - 1) * pageSize,
                      take: pageSize,
                      select: {
                          id: true,
                          visitNumber: true,
                          visitDate: true,
                          description: true,
                          nextScheduledDate: true,
                          teacherName: true,
                          teacherRole: true,
                          createdAt: true,
                          photos: {
                              select: {
                                  id: true,
                                  fileName: true,
                                  fileUrl: true,
                                  fileType: true,
                                  fileSize: true,
                              },
                              orderBy: { uploadedAt: "asc" },
                          },
                      },
                  });

        const data: HomeVisitListResponse = {
            visits,
            pagination: {
                page,
                pageSize,
                total,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1,
            },
        };
        return total === 0 ? queryEmpty(data) : querySuccess(data);
    } catch (error) {
        return handleQueryError("Error fetching home visits:", error);
    }
}

/** Create a home visit, or return the visit this request already created. */
export async function createHomeVisit(
    data: CreateHomeVisitInput,
): Promise<CreateHomeVisitResult> {
    let commitMayHaveStarted = false;
    let result: CreateHomeVisitResult;
    try {
        const { user } = await requireAuth();
        if (user.role === "system_admin") {
            return {
                status: "rejected",
                message: ERROR_MESSAGES.role.systemAdminReadonly("แก้ไขข้อมูล"),
            };
        }

        const parsed = createHomeVisitSchema.safeParse(data);
        if (!parsed.success) {
            const invalidKey = parsed.error.issues.some(
                ({ path }) => path[0] === "idempotencyKey",
            );
            return {
                status: "rejected",
                message: invalidKey
                    ? HOME_VISIT_REQUEST_KEY_ERROR_MESSAGE
                    : HOME_VISIT_CREATE_ERROR_MESSAGE,
            };
        }
        const input = parsed.data;

        // Each retry starts a fresh transaction. PostgreSQL cannot read a
        // winning receipt inside a transaction aborted by a unique violation.
        for (let attempt = 1; ; attempt++) {
            commitMayHaveStarted = false;
            try {
                result = await prisma.$transaction(
                    async (tx) => {
                        const outcome = await createOrReplayHomeVisit(tx, input, user.id);
                        // Prisma commits only after the interactive callback returns.
                        commitMayHaveStarted = outcome.status === "success";
                        return outcome;
                    },
                    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
                );
                break;
            } catch (error) {
                if (!isRetryableHomeVisitCreateError(error)) throw error;
                if (attempt >= MAX_CREATE_ATTEMPTS) {
                    // This attempt rolled back, but a concurrent request with
                    // the same key may have won. Have the client keep its key.
                    commitMayHaveStarted = true;
                    throw error;
                }
                const backoff = 10 * 2 ** (attempt - 1);
                await delay(backoff + randomInt(backoff));
            }
        }
        if (result.status !== "success") return result;
    } catch (error) {
        return handleActionError<CreateHomeVisitResult>({
            context: "Error creating home visit:",
            error,
            fallback: commitMayHaveStarted
                ? { status: "unconfirmed" }
                : { status: "rejected", message: HOME_VISIT_CREATE_ERROR_MESSAGE },
        });
    }

    try {
        revalidatePath(`/students/${data.studentId}`);
    } catch (error) {
        return handleActionError<CreateHomeVisitResult>({
            context: "Error revalidating committed home visit:",
            error,
            fallback: result,
        });
    }
    return result;
}

/**
 * Soft delete a home visit and enqueue its photos for durable cleanup
 */
export async function deleteHomeVisit(
    visitId: string,
): Promise<{ success: boolean; message?: string }> {
    try {
        const validated = deleteHomeVisitSchema.parse({ visitId });
        const session = await requireAuth();

        if (session.user.role === "system_admin") {
            return {
                success: false,
                message: ERROR_MESSAGES.role.systemAdminReadonly("แก้ไขข้อมูล"),
            };
        }

        const visit = await prisma.homeVisit.findUnique({
            where: { id: validated.visitId, deletedAt: null },
            select: { studentId: true },
        });

        if (!visit) {
            return { success: false, message: HOME_VISIT_NOT_FOUND_MESSAGE };
        }

        const { allowed, error } = await verifyStudentAccessForUser({
            studentId: visit.studentId,
            userId: session.user.id,
            userRole: session.user.role,
            mode: "manage",
        });

        if (!allowed) {
            return { success: false, message: error || "ไม่มีสิทธิ์เข้าถึง" };
        }

        const deleteResult = await softDeleteHomeVisitAndEnqueueFiles({
            visitId: validated.visitId,
            deletedById: session.user.id,
        });

        if (!deleteResult.deleted) {
            return { success: false, message: deleteResult.message };
        }

        await revalidateCommitted("Home visit deletion", [
            () => revalidatePath(`/students/${deleteResult.studentId}`),
        ]);

        return { success: true };
    } catch (error) {
        return handleActionError({
            context: "Error deleting home visit:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการลบข้อมูล",
            },
        });
    }
}
