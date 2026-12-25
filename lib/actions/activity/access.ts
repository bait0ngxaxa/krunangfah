import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { getStudentActionBlockedMessage } from "@/lib/constants/student-status";

type ActivityAccessMode = "read" | "manage";

interface ActivityAccessResult {
    allowed: boolean;
    error?: string;
}

/**
 * Read access follows school/class scope.
 * Manage access adds the business rule that class_teacher cannot continue
 * activity work after the student has been referred onward.
 *
 * Manage access also trusts only persisted actor state: the stored role decides,
 * and closed accounts and disabled students or schools are refused. A mutation
 * must repeat this check with its transaction client on every attempt, because
 * an earlier answer may be outdated by the time the write runs.
 */
export async function verifyStudentActivityAccess(
    studentId: string,
    userId: string,
    userRole: string,
    mode: ActivityAccessMode = "read",
    client: Pick<Prisma.TransactionClient, "user" | "student"> = prisma,
): Promise<ActivityAccessResult> {
    if (userRole === "system_admin") {
        const student = await client.student.findUnique({
            where: { id: studentId },
            select: { id: true, status: true },
        });

        if (!student) {
            return { allowed: false, error: "ไม่พบข้อมูลนักเรียน" };
        }

        const statusError =
            mode === "manage"
                ? getStudentActionBlockedMessage(student.status)
                : null;

        return statusError
            ? { allowed: false, error: statusError }
            : { allowed: true };
    }

    const [user, student] = await Promise.all([
        client.user.findUnique({
            where: { id: userId },
            select: {
                role: true,
                deletedAt: true,
                schoolId: true,
                teacher: {
                    select: {
                        advisoryClass: true,
                    },
                },
            },
        }),
        client.student.findUnique({
            where: { id: studentId },
            select: {
                schoolId: true,
                class: true,
                status: true,
                disabledAt: true,
                school: { select: { disabledAt: true } },
                referral: {
                    select: {
                        id: true,
                    },
                },
            },
        }),
    ]);

    if (!user?.schoolId) {
        return { allowed: false, error: "ไม่พบข้อมูลโรงเรียน" };
    }

    if (!student) {
        return { allowed: false, error: "ไม่พบข้อมูลนักเรียน" };
    }

    if (student.schoolId !== user.schoolId) {
        return { allowed: false, error: "ไม่มีสิทธิ์เข้าถึงข้อมูลนี้" };
    }

    if (mode === "manage") {
        if (user.deletedAt) {
            return { allowed: false, error: "ไม่มีสิทธิ์เข้าถึงข้อมูลนี้" };
        }
        if (user.role === "system_admin") {
            return {
                allowed: false,
                error: ERROR_MESSAGES.role.systemAdminReadonlyActivity,
            };
        }
        // The actor belongs to this same school, so one check covers both.
        if (student.disabledAt || student.school.disabledAt) {
            return { allowed: false, error: "ข้อมูลนักเรียนนี้ถูกปิดใช้งานแล้ว" };
        }
    }

    const effectiveRole = mode === "manage" ? user.role : userRole;
    if (effectiveRole !== "class_teacher") {
        const statusError =
            mode === "manage"
                ? getStudentActionBlockedMessage(student.status)
                : null;

        return statusError
            ? { allowed: false, error: statusError }
            : { allowed: true };
    }

    const advisoryClass = user.teacher?.advisoryClass;
    if (!advisoryClass || student.class !== advisoryClass) {
        return {
            allowed: false,
            error: "คุณสามารถเข้าถึงข้อมูลได้เฉพาะนักเรียนในห้องที่คุณดูแลเท่านั้น",
        };
    }

    const statusError =
        mode === "manage"
            ? getStudentActionBlockedMessage(student.status)
            : null;
    if (statusError) {
        return { allowed: false, error: statusError };
    }

    if (mode === "manage" && student.referral) {
        return {
            allowed: false,
            error: ERROR_MESSAGES.activity.classTeacherReferredLocked,
        };
    }

    return { allowed: true };
}
