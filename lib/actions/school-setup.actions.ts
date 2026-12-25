"use server";

import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { requireAuth } from "@/lib/auth/session";
import {
    canManageSchoolClasses,
    canViewSchoolClasses,
} from "@/lib/auth/teacher-management-policy";
import {
    ensureSchoolClassTermsForAcademicYear,
    resolveSchoolClassTerm,
} from "@/lib/services/school-class-term-service";
import {
    createSchoolClassWithTerms,
    resolveClassTermWritePlan,
    restoreArchivedSchoolClass,
    updateSchoolClassTermCount,
} from "@/lib/services/school-class-term-writes";
import { removeOrArchiveSchoolClass } from "@/lib/services/school-class-removal";
import { revalidatePath } from "next/cache";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import { normalizeClassName } from "@/lib/utils/class-normalizer";
import { schoolInfoSchema } from "@/lib/validations/school.validation";
import { revalidateDashboardCache } from "./dashboard/cache";
import { revalidateAnalyticsCache } from "./analytics/cache";
import { handleActionError, handleQueryError } from "./error-handler";
import { revalidateCommitted } from "./post-commit-revalidation";
import {
    queryEmpty,
    queryForbidden,
    querySuccess,
    type QueryResult,
} from "./query-result";
import type {
    SchoolClassItem,
    SchoolSetupResponse,
    ClassActionResponse,
} from "@/types/school-setup.types";

const CLASSES_PATH = "/school/classes";

/**
 * Re-reads schoolId from DB right after createSchoolAndLink.
 * Falls back to the value in session if present.
 */
async function resolveSchoolId(
    userId: string,
    sessionSchoolId: string | null | undefined,
): Promise<string | null> {
    if (sessionSchoolId) return sessionSchoolId;
    const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { schoolId: true },
    });
    return dbUser?.schoolId ?? null;
}

const classNameSchema = z
    .string()
    .min(1, "กรุณากรอกชื่อห้องเรียน")
    .max(INPUT_LIMITS.school.className, "ชื่อห้องเรียนยาวเกินไป");

const expectedStudentCountSchema = z
    .number()
    .int("จำนวนนักเรียนต้องเป็นจำนวนเต็ม")
    .min(1, "จำนวนนักเรียนต้องมากกว่า 0")
    .max(
        INPUT_LIMITS.school.classStudentCount,
        `จำนวนนักเรียนต้องไม่เกิน ${INPUT_LIMITS.school.classStudentCount} คน`,
    );

class SchoolClaimError extends Error {}

/** Refreshes pages after a class change has committed. */
async function revalidateClassPages(schoolId: string): Promise<void> {
    await revalidateCommitted("School class change", [
        () => revalidatePath(CLASSES_PATH),
        () => revalidateAnalyticsCache(schoolId),
    ]);
}

/**
 * สร้างโรงเรียนและผูก schoolId เข้ากับ user ปัจจุบัน (school_admin only)
 */
export async function createSchoolAndLink(input: {
    name: string;
    province?: string;
}): Promise<SchoolSetupResponse> {
    try {
        const session = await requireAuth();

        if (session.user.role !== "school_admin") {
            return {
                success: false,
                message:
                    session.user.role === "system_admin"
                        ? "system_admin ไม่ต้องตั้งค่าโรงเรียน"
                        : "ไม่มีสิทธิ์สร้างโรงเรียน",
            };
        }

        const parsed = schoolInfoSchema.safeParse(input);
        if (!parsed.success) {
            return { success: false, message: parsed.error.issues[0].message };
        }

        const school = await prisma.$transaction(
            async (tx) => {
                const newSchool = await tx.school.create({
                    data: {
                        name: parsed.data.name,
                        province: parsed.data.province || null,
                    },
                });

                // The conditional write is the lock-free claim that prevents concurrent requests.
                const claimedUser = await tx.user.updateMany({
                    where: {
                        id: session.user.id,
                        role: "school_admin",
                        schoolId: null,
                    },
                    data: {
                        schoolId: newSchool.id,
                        isPrimary: true,
                        onboardingStatus: "SCHOOL_CREATED",
                    },
                });

                if (claimedUser.count !== 1) {
                    throw new SchoolClaimError();
                }

                return newSchool;
            },
            { maxWait: 10000, timeout: 15000 },
        );

        await revalidateCommitted("School setup", [
            () => revalidateDashboardCache(),
        ]);

        return {
            success: true,
            message: "สร้างโรงเรียนสำเร็จ",
            data: { schoolId: school.id },
        };
    } catch (error) {
        if (error instanceof SchoolClaimError) {
            return {
                success: false,
                message: "คุณมีโรงเรียนอยู่แล้วหรือไม่มีสิทธิ์สร้างโรงเรียน",
            };
        }

        return handleActionError({
            context: "createSchoolAndLink error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการสร้างโรงเรียน",
            },
        });
    }
}

/**
 * เพิ่มห้องเรียนเข้าโรงเรียน (school_admin only)
 */
export async function addSchoolClass(
    name: string,
    expectedStudentCount: number,
    academicYearId?: string,
): Promise<ClassActionResponse> {
    try {
        const session = await requireAuth();
        if (!canManageSchoolClasses(session.user)) {
            return { success: false, message: "ไม่มีสิทธิ์จัดการห้องเรียน" };
        }
        const schoolId = await resolveSchoolId(
            session.user.id,
            session.user.schoolId,
        );

        if (!schoolId) {
            return { success: false, message: "กรุณาตั้งค่าโรงเรียนก่อน" };
        }

        const parsedName = classNameSchema.safeParse(name.trim());
        if (!parsedName.success) {
            return {
                success: false,
                message: parsedName.error.issues[0].message,
            };
        }

        const parsedCount =
            expectedStudentCountSchema.safeParse(expectedStudentCount);
        if (!parsedCount.success) {
            return {
                success: false,
                message: parsedCount.error.issues[0].message,
            };
        }

        // Normalize ชื่อห้องเรียนให้เป็นรูปแบบมาตรฐาน เช่น "ม1/2" → "ม.1/2"
        const normalizedName = normalizeClassName(parsedName.data);

        // Intentionally includes archived classes: re-adding one restores it.
        const existing = await prisma.schoolClass.findUnique({
            where: { schoolId_name: { schoolId, name: normalizedName } },
            select: { id: true, archivedAt: true },
        });

        if (existing && existing.archivedAt === null) {
            return {
                success: false,
                message: `ห้อง "${normalizedName}" มีอยู่แล้ว`,
            };
        }

        const termPlan = await resolveClassTermWritePlan(academicYearId);
        if (!termPlan.ok) {
            return { success: false, message: termPlan.message };
        }

        const classInput = {
            name: normalizedName,
            expectedStudentCount: parsedCount.data,
            termIds: termPlan.plan.newClassTermIds,
        };
        const schoolClass = existing
            ? await restoreArchivedSchoolClass({ ...classInput, classId: existing.id })
            : await createSchoolClassWithTerms({ ...classInput, schoolId });

        await revalidateClassPages(schoolId);

        return {
            success: true,
            message: "เพิ่มห้องเรียนสำเร็จ",
            data: schoolClass,
        };
    } catch (error) {
        return handleActionError({
            context: "addSchoolClass error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการเพิ่มห้องเรียน",
            },
        });
    }
}

/**
 * อัปเดตจำนวนนักเรียนจริงของห้องเรียน ใช้เป็นตัวหารใน analytics coverage
 */
export async function updateSchoolClassStudentCount(
    id: string,
    expectedStudentCount: number,
    academicYearId?: string,
): Promise<ClassActionResponse> {
    try {
        const session = await requireAuth();
        if (!canManageSchoolClasses(session.user)) {
            return { success: false, message: "ไม่มีสิทธิ์จัดการห้องเรียน" };
        }
        const schoolId = await resolveSchoolId(
            session.user.id,
            session.user.schoolId,
        );

        if (!schoolId) {
            return { success: false, message: "ไม่พบโรงเรียนของคุณ" };
        }

        const parsedCount =
            expectedStudentCountSchema.safeParse(expectedStudentCount);
        if (!parsedCount.success) {
            return {
                success: false,
                message: parsedCount.error.issues[0].message,
            };
        }

        const schoolClass = await prisma.schoolClass.findFirst({
            where: { id, schoolId, archivedAt: null },
            select: { id: true, name: true },
        });
        if (!schoolClass) {
            return { success: false, message: "ไม่พบห้องเรียนที่ต้องการแก้ไข" };
        }

        const termPlan = await resolveClassTermWritePlan(academicYearId);
        if (!termPlan.ok) {
            return { success: false, message: termPlan.message };
        }

        await updateSchoolClassTermCount({
            schoolClassId: id,
            expectedStudentCount: parsedCount.data,
            plan: termPlan.plan,
        });

        await revalidateClassPages(schoolId);

        return {
            success: true,
            message: "อัปเดตจำนวนนักเรียนสำเร็จ",
            data: { ...schoolClass, expectedStudentCount: parsedCount.data },
        };
    } catch (error) {
        return handleActionError({
            context: "updateSchoolClassStudentCount error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการอัปเดตจำนวนนักเรียน",
            },
        });
    }
}

/**
 * ลบห้องเรียน (school_admin only)
 */
export async function removeSchoolClass(
    id: string,
): Promise<ClassActionResponse> {
    try {
        const session = await requireAuth();
        if (!canManageSchoolClasses(session.user)) {
            return { success: false, message: "ไม่มีสิทธิ์จัดการห้องเรียน" };
        }
        const schoolId = await resolveSchoolId(
            session.user.id,
            session.user.schoolId,
        );

        if (!schoolId) {
            return { success: false, message: "ไม่พบโรงเรียนของคุณ" };
        }

        const removal = await removeOrArchiveSchoolClass(schoolId, id);
        if (removal.kind === "not_found") {
            return { success: false, message: "ไม่พบห้องเรียนที่ต้องการลบ" };
        }
        if (removal.kind === "blocked") {
            return { success: false, message: removal.message };
        }

        await revalidateClassPages(schoolId);

        return {
            success: true,
            outcome: removal.kind,
            message:
                removal.kind === "archived"
                    ? `เก็บห้อง "${removal.name}" เข้าคลังแล้ว ข้อมูลเทอมก่อนหน้ายังอยู่ครบ`
                    : `ลบห้อง "${removal.name}" สำเร็จ`,
        };
    } catch (error) {
        return handleActionError({
            context: "removeSchoolClass error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการลบห้องเรียน",
            },
        });
    }
}

/**
 * ดึงรายการห้องเรียนของโรงเรียนตัวเอง
 */
export async function getSchoolClasses(
    academicYearId?: string,
): Promise<QueryResult<SchoolClassItem[]>> {
    try {
        const session = await requireAuth();
        if (!canViewSchoolClasses(session.user)) {
            return queryForbidden("ไม่มีสิทธิ์ดูข้อมูลห้องเรียน");
        }

        const schoolId = await resolveSchoolId(
            session.user.id,
            session.user.schoolId,
        );

        if (!schoolId) return queryEmpty([]);

        const term = await resolveSchoolClassTerm(academicYearId);
        // Self-heal only the current term. A past term with no row means the
        // class did not exist then; creating one would corrupt its coverage.
        if (term?.isCurrent) {
            await ensureSchoolClassTermsForAcademicYear(schoolId, term.id);
        }
        const classes = await prisma.schoolClass.findMany({
            where: { schoolId, archivedAt: null },
            orderBy: { name: "asc" },
            select: {
                id: true,
                name: true,
                terms: {
                    where: { academicYearId: term?.id ?? "" },
                    select: { expectedStudentCount: true },
                    take: 1,
                },
            },
        });

        const schoolClasses = classes.map((schoolClass) => ({
            id: schoolClass.id,
            name: schoolClass.name,
            expectedStudentCount:
                schoolClass.terms[0]?.expectedStudentCount ?? null,
        }));

        return schoolClasses.length === 0
            ? queryEmpty(schoolClasses)
            : querySuccess(schoolClasses);
    } catch (error) {
        return handleQueryError("Get school classes error:", error);
    }
}

/**
 * ชื่อห้องที่เก็บเข้าคลังแล้วของโรงเรียนตัวเอง เพิ่มชื่อเดิมซ้ำจะกู้คืนห้องนั้น
 * Read-only: lets the editor say "will restore" before anything is written.
 */
export async function getArchivedSchoolClassNames(): Promise<
    QueryResult<string[]>
> {
    try {
        const session = await requireAuth();
        if (!canManageSchoolClasses(session.user)) {
            return queryForbidden("ไม่มีสิทธิ์จัดการห้องเรียน");
        }

        const schoolId = await resolveSchoolId(
            session.user.id,
            session.user.schoolId,
        );
        if (!schoolId) return queryEmpty([]);

        const archived = await prisma.schoolClass.findMany({
            where: { schoolId, archivedAt: { not: null } },
            select: { name: true },
            orderBy: { name: "asc" },
        });
        const names = archived.map((schoolClass) => schoolClass.name);

        return names.length === 0 ? queryEmpty(names) : querySuccess(names);
    } catch (error) {
        return handleQueryError("Get archived school class names error:", error);
    }
}
