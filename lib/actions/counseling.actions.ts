/**
 * Server Actions for Counseling Sessions
 * การจัดการบันทึกการให้คำปรึกษา
 *
 * Access control:
 * - school_admin: ดูได้ทุกนักเรียนในโรงเรียน
 * - class_teacher: ดูได้เฉพาะนักเรียนในห้องที่ดูแล (advisoryClass)
 */

"use server";

import { createHash, randomInt } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { requireAuth } from "@/lib/auth/session";
import { revalidatePath } from "next/cache";
import { logError } from "@/lib/utils/logging";
import { handleActionError, handleQueryError } from "./error-handler";
import { queryEmpty, querySuccess, type QueryResult } from "./query-result";
import { verifyStudentAccessForUser } from "@/lib/security/student-access";
import {
    COUNSELING_ACADEMIC_YEAR_DATE_ERROR_MESSAGE,
    COUNSELING_CREATE_UNKNOWN_MESSAGE,
    counselingSessionSchema,
    type CounselingSessionInput,
} from "@/lib/validations/counseling.validation";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import type { OffsetPagination } from "@/types/pagination.types";
import type { AcademicYearDateRange } from "@/lib/utils/student-detail-filters";
import { isDateWithinAcademicYear } from "@/lib/utils/academic-year";
import {
    canMutateAcademicYearContext,
    LATEST_CARE_RECORD_ONLY_MESSAGE,
} from "@/lib/actions/care-record-current-policy";

export interface CounselingSession {
    id: string;
    sessionNumber: number;
    sessionDate: Date;
    counselorName: string;
    summary: string;
    createdAt: Date;
}

const CREATED_COUNSELING_SELECT = {
    id: true,
    studentId: true,
    academicYearId: true,
    sessionNumber: true,
    sessionDate: true,
    counselorName: true,
    summary: true,
    createdById: true,
    createdAt: true,
    updatedAt: true,
} satisfies Prisma.CounselingSessionSelect;

type CreatedCounselingSession = Prisma.CounselingSessionGetPayload<{
    select: typeof CREATED_COUNSELING_SELECT;
}>;

type CreateCounselingSessionResult =
    | { success: true; session: CreatedCounselingSession; replayed?: true }
    | {
          success: false;
          message: string;
          outcome?: "unknown" | "conflict" | "unavailable";
          session?: never;
      };

const MAX_CREATE_ATTEMPTS = 5;
const DEFAULT_COUNSELING_PAGE_SIZE = 10;
const MAX_COUNSELING_PAGE_SIZE = 50;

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
        pageSize <= MAX_COUNSELING_PAGE_SIZE
            ? pageSize
            : DEFAULT_COUNSELING_PAGE_SIZE;

    return { page: safePage, pageSize: safePageSize };
}

interface ResolvedAcademicYear {
    id: string;
    startDate: Date;
    endDate: Date;
}

async function resolveAcademicYear(
    tx: Prisma.TransactionClient,
    academicYearId: string | undefined,
): Promise<ResolvedAcademicYear | null> {
    if (academicYearId) {
        const selectedYear = await tx.academicYear.findUnique({
            where: { id: academicYearId },
            select: { id: true, startDate: true, endDate: true },
        });
        return selectedYear;
    }

    const currentYear = await tx.academicYear.findFirst({
        where: { isCurrent: true },
        select: { id: true, startDate: true, endDate: true },
    });
    return currentYear;
}

function buildAcademicYearRecordFilter(
    academicYearId?: string,
    dateRange?: AcademicYearDateRange,
): Prisma.CounselingSessionWhereInput {
    if (academicYearId && dateRange) {
        return {
            OR: [
                { academicYearId },
                {
                    academicYearId: null,
                    sessionDate: {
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
            sessionDate: {
                gte: dateRange.startDate,
                lte: dateRange.endDate,
            },
        };
    }

    return {};
}

export interface CounselingSessionListResponse {
    sessions: CounselingSession[];
    pagination: OffsetPagination;
}

/**
 * Get all counseling sessions for a student
 */
export async function getCounselingSessions(
    studentId: string,
    options?: {
        page?: number;
        pageSize?: number;
        academicYearId?: string;
        dateRange?: AcademicYearDateRange;
    },
): Promise<QueryResult<CounselingSessionListResponse>> {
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

        const whereClause: Prisma.CounselingSessionWhereInput = {
            studentId,
            deletedAt: null,
            ...buildAcademicYearRecordFilter(
                options?.academicYearId,
                options?.dateRange,
            ),
        };
        const total = await prisma.counselingSession.count({
            where: whereClause,
        });
        const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
        const page = totalPages === 0 ? 1 : Math.min(requestedPage, totalPages);

        const sessions =
            total === 0
                ? []
                : await prisma.counselingSession.findMany({
                      where: whereClause,
                      orderBy: { sessionNumber: "asc" },
                      skip: (page - 1) * pageSize,
                      take: pageSize,
                      select: {
                          id: true,
                          sessionNumber: true,
                          sessionDate: true,
                          counselorName: true,
                          summary: true,
                          createdAt: true,
                      },
                  });

        const data: CounselingSessionListResponse = {
            sessions,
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
        return handleQueryError("Error fetching counseling sessions:", error);
    }
}

/**
 * Create or replay a counseling session under current student manage access.
 */
export async function createCounselingSession(
    data: CounselingSessionInput,
): Promise<CreateCounselingSessionResult> {
    try {
        const { user } = await requireAuth();
        if (user.role === "system_admin") {
            return {
                success: false,
                message: ERROR_MESSAGES.role.systemAdminReadonlyActivity,
            };
        }

        const parsed = counselingSessionSchema.safeParse(data);
        if (!parsed.success) {
            return { success: false, message: "ข้อมูลการบันทึกคำปรึกษาไม่ถูกต้อง" };
        }
        const input = parsed.data;

        // Each retry starts a fresh transaction. In particular, PostgreSQL
        // cannot read a winning receipt inside a transaction aborted by P2002.
        for (let attempt = 0; ; attempt++) {
            let result: CreateCounselingSessionResult;
            try {
                result = await prisma.$transaction(
                    async (tx) => {
                        const access = await verifyStudentAccessForUser({
                            studentId: input.studentId,
                            userId: user.id,
                            userRole: user.role,
                            mode: "manage",
                        }, tx);
                        if (!access.allowed || !access.schoolId) {
                            return {
                                success: false,
                                message: access.error || "ไม่มีสิทธิ์เข้าถึง",
                            };
                        }
                        return createOrReplayCounseling(tx, input, user.id, access.schoolId);
                    },
                    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
                );
            } catch (error) {
                if (attempt >= MAX_CREATE_ATTEMPTS - 1 || !isRetryableCreateError(error)) {
                    throw error;
                }
                const backoff = 10 * 2 ** attempt;
                await delay(backoff + randomInt(backoff));
                continue;
            }

            // An invalidation failure is outside the transaction. An explicit
            // replay can repair it without allocating another session number.
            if (result.success) revalidatePath(`/students/${input.studentId}`);
            return result;
        }
    } catch (error) {
        return handleActionError({
            context: "Error creating counseling session:",
            error,
            fallback: {
                success: false,
                outcome: "unknown",
                message: COUNSELING_CREATE_UNKNOWN_MESSAGE,
            },
        });
    }
}

async function createOrReplayCounseling(
    tx: Prisma.TransactionClient,
    input: CounselingSessionInput,
    actorId: string,
    schoolId: string,
): Promise<CreateCounselingSessionResult> {
    const { studentId, idempotencyKey, sessionDate, counselorName, summary } = input;
    const scopeHash = hashRequest(["counseling-scope-v1", actorId, schoolId, studentId]);
    const receipt = await tx.counselingCreationReceipt.findUnique({
        where: { key: idempotencyKey },
    });

    if (receipt) {
        // An omitted term on replay uses the committed term, even if the
        // default or latest screening has changed since the original write.
        if (
            receipt.scopeHash !== scopeHash ||
            (input.academicYearId && input.academicYearId !== receipt.academicYearId)
        ) {
            return { success: false, message: "ไม่สามารถใช้คำขอบันทึกนี้ได้" };
        }

        if (receipt.fingerprint !== fingerprintCreation(input, scopeHash, receipt.academicYearId)) {
            return {
                success: false,
                outcome: "conflict",
                message: "คำขอนี้ถูกใช้กับข้อมูลอื่นแล้ว กรุณาตรวจสอบรายการล่าสุด",
            };
        }

        const session = await tx.counselingSession.findUnique({
            where: {
                id: receipt.sessionId,
                studentId,
                academicYearId: receipt.academicYearId,
                createdById: actorId,
                deletedAt: null,
            },
            select: CREATED_COUNSELING_SELECT,
        });
        return session
            ? { success: true, session, replayed: true }
            : {
                  success: false,
                  outcome: "unavailable",
                  message: "คำขอนี้เคยบันทึกแล้ว แต่รายการไม่พร้อมใช้งาน",
              };
    }

    const academicYear = await resolveAcademicYear(tx, input.academicYearId);
    if (!academicYear) {
        return { success: false, message: "ไม่พบปี/เทอมสำหรับบันทึกนี้" };
    }
    if (!isDateWithinAcademicYear(sessionDate, academicYear)) {
        return { success: false, message: COUNSELING_ACADEMIC_YEAR_DATE_ERROR_MESSAGE };
    }
    if (!(await canMutateAcademicYearContext(studentId, academicYear.id, tx))) {
        return { success: false, message: LATEST_CARE_RECORD_ONLY_MESSAGE };
    }

    const sessionNumbers = await tx.counselingSession.aggregate({
        where: { studentId },
        _max: { sessionNumber: true },
    });
    const session = await tx.counselingSession.create({
        data: {
            studentId,
            academicYearId: academicYear.id,
            sessionNumber: (sessionNumbers._max.sessionNumber ?? 0) + 1,
            sessionDate,
            counselorName,
            summary,
            createdById: actorId,
        },
        select: CREATED_COUNSELING_SELECT,
    });
    await tx.counselingCreationReceipt.create({
        data: {
            key: idempotencyKey,
            scopeHash,
            academicYearId: academicYear.id,
            fingerprint: fingerprintCreation(input, scopeHash, academicYear.id),
            sessionId: session.id,
        },
    });

    return { success: true, session };
}

function hashRequest(parts: string[]): string {
    return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

function fingerprintCreation(
    input: CounselingSessionInput,
    scopeHash: string,
    academicYearId: string,
): string {
    return hashRequest([
        "counseling-create-v1",
        input.idempotencyKey,
        scopeHash,
        academicYearId,
        input.sessionDate.toISOString(),
        input.counselorName,
        input.summary,
    ]);
}

function isRetryableCreateError(error: unknown): boolean {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
    if (error.code === "P2034") return true;
    if (error.code !== "P2002") return false;
    const target = error.meta?.target;
    return Array.isArray(target) && (
        (target.length === 1 && target[0] === "key") ||
        (target.length === 2 && target.includes("studentId") && target.includes("sessionNumber"))
    );
}

