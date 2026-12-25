/**
 * Student Referral Actions
 * ส่งต่อนักเรียนระหว่างครูในโรงเรียนเดียวกัน
 *
 * Access control:
 * - class_teacher: ส่งต่อได้เฉพาะนักเรียนใน advisoryClass
 * - school_admin: ส่งต่อนักเรียนได้ทุกคนในโรงเรียน
 * - system_admin: ส่งต่อนักเรียนได้ทุกคน
 */

"use server";

import { prisma } from "@/lib/database/prisma";
import { requireAuth, isSystemAdmin } from "@/lib/auth/session";
import { handleActionError } from "./error-handler";
import { revalidateCommitted } from "./post-commit-revalidation";
import { handleQueryError } from "./error-handler";
import {
    queryEmpty,
    queryForbidden,
    querySuccess,
    type QueryResult,
} from "./query-result";
import { revalidateStudentsCache } from "./student/cache";
import {
    createReferralSchema,
    revokeReferralSchema,
} from "@/lib/validations/referral.validation";
import { getStudentActionBlockedMessage } from "@/lib/constants/student-status";
import { getViewerContext } from "@/lib/auth/viewer-context";
import {
    createActiveStudentReferral,
    revokeActiveStudentReferral,
} from "@/lib/services/student-referral-command";
import {
    buildActiveReferralStaffScope,
    buildReferralStudentScope,
} from "@/lib/services/student-referral-policy";
import type {
    ReferralActionResponse,
    TeacherPickerOption,
    ReferredOutStudent,
} from "@/types/referral.types";

/**
 * Create a new active student referral.
 * Previous revoked or closed rows remain immutable history.
 */
export async function createStudentReferral(input: {
    studentId: string;
    toTeacherUserId: string;
}): Promise<ReferralActionResponse> {
    try {
        const validated = createReferralSchema.parse(input);
        const session = await requireAuth();
        const userId = session.user.id;
        const userRole = session.user.role;

        // Fetch student + current user data in parallel
        const [student, fromUser, toUser] = await Promise.all([
            prisma.student.findUnique({
                where: { id: validated.studentId },
                select: {
                    id: true,
                    class: true,
                    schoolId: true,
                    status: true,
                    referral: {
                        select: { toTeacherUserId: true },
                    },
                },
            }),
            prisma.user.findUnique({
                where: { id: userId },
                select: {
                    schoolId: true,
                    teacher: {
                        select: {
                            advisoryClass: true,
                            firstName: true,
                            lastName: true,
                        },
                    },
                },
            }),
            prisma.user.findUnique({
                where: { id: validated.toTeacherUserId },
                select: {
                    id: true,
                    schoolId: true,
                    deletedAt: true,
                    school: { select: { disabledAt: true } },
                    teacher: { select: { firstName: true, lastName: true } },
                },
            }),
        ]);

        if (!student) {
            return { success: false, message: "ไม่พบข้อมูลนักเรียน" };
        }

        // Authorize access to the student before evaluating sensitive state.
        if (!isSystemAdmin(userRole)) {
            if (!fromUser?.schoolId || fromUser.schoolId !== student.schoolId) {
                return {
                    success: false,
                    message: "ไม่มีสิทธิ์เข้าถึงนักเรียนนี้",
                };
            }

            if (userRole === "class_teacher") {
                const advisoryClass = fromUser.teacher?.advisoryClass;
                const isInAdvisoryClass =
                    advisoryClass && student.class === advisoryClass;

                if (!isInAdvisoryClass) {
                    return {
                        success: false,
                        message:
                            "คุณสามารถส่งต่อได้เฉพาะนักเรียนในห้องที่คุณดูแลเท่านั้น",
                    };
                }
            }
        }

        if (
            !toUser ||
            !toUser.teacher ||
            toUser.deletedAt ||
            toUser.school?.disabledAt
        ) {
            return { success: false, message: "ไม่พบข้อมูลครูปลายทาง" };
        }
        if (validated.toTeacherUserId === userId) {
            return { success: false, message: "ไม่สามารถส่งต่อให้ตัวเองได้" };
        }

        const statusError = getStudentActionBlockedMessage(student.status);
        if (statusError) {
            return { success: false, message: statusError };
        }

        // Access control
        if (!isSystemAdmin(userRole)) {
            // Target teacher must be in the same school
            if (toUser.schoolId !== student.schoolId) {
                return {
                    success: false,
                    message: "ครูปลายทางไม่ได้อยู่ในโรงเรียนเดียวกัน",
                };
            }

            // ส่งต่อได้เฉพาะให้ school_admin เท่านั้น (ทั้ง school_admin และ class_teacher)
            const targetUser = await prisma.user.findUnique({
                where: { id: validated.toTeacherUserId },
                select: { role: true },
            });
            if (targetUser?.role !== "school_admin") {
                return {
                    success: false,
                    message: "สามารถส่งต่อให้ครูนางฟ้าเท่านั้น",
                };
            }
        }

        const referral = await createActiveStudentReferral({
            studentId: validated.studentId,
            fromTeacherUserId: userId,
            toTeacherUserId: validated.toTeacherUserId,
        });
        if (!referral) {
            return {
                success: false,
                message: "นักเรียนมีการส่งต่อที่กำลังดำเนินการอยู่แล้ว",
            };
        }

        await revalidateCommitted("Student referral creation", [
            () => revalidateStudentsCache(student.schoolId, student.id),
        ]);

        const fromName = fromUser?.teacher
            ? `${fromUser.teacher.firstName} ${fromUser.teacher.lastName}`
            : "ไม่ทราบ";
        const toName = `${toUser.teacher.firstName} ${toUser.teacher.lastName}`;

        return {
            success: true,
            message: `ส่งต่อนักเรียนให้ ${toName} เรียบร้อยแล้ว`,
            data: {
                id: referral.id,
                studentId: referral.studentId,
                fromTeacherUserId: referral.fromTeacherUserId,
                toTeacherUserId: referral.toTeacherUserId,
                fromTeacherName: fromName,
                toTeacherName: toName,
                createdAt: referral.createdAt,
            },
        };
    } catch (error) {
        return handleActionError({
            context: "Error creating student referral:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการส่งต่อนักเรียน",
            },
        });
    }
}

/**
 * Revoke a student referral
 * Only fromTeacher, school_admin, or system_admin can revoke
 */
export async function revokeStudentReferral(input: {
    referralId: string;
}): Promise<ReferralActionResponse> {
    try {
        const validated = revokeReferralSchema.parse(input);
        const session = await requireAuth();
        const userId = session.user.id;
        const userRole = session.user.role;

        const referral = await prisma.studentReferral.findUnique({
            where: { id: validated.referralId },
            include: {
                student: { select: { schoolId: true } },
            },
        });

        if (!referral) {
            return { success: false, message: "ไม่พบข้อมูลการส่งต่อ" };
        }

        // Access control: only fromTeacher, school_admin of same school, or system_admin
        if (!isSystemAdmin(userRole)) {
            if (
                userRole === "class_teacher" &&
                referral.fromTeacherUserId !== userId
            ) {
                return {
                    success: false,
                    message:
                        "คุณสามารถเรียกคืนได้เฉพาะการส่งต่อที่คุณสร้างเท่านั้น",
                };
            }

            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: {
                    role: true,
                    schoolId: true,
                    deletedAt: true,
                    school: { select: { disabledAt: true } },
                },
            });
            if (
                user?.role !== userRole ||
                user.deletedAt ||
                user.school?.disabledAt ||
                user.schoolId !== referral.student.schoolId
            ) {
                return {
                    success: false,
                    message: "ไม่มีสิทธิ์เรียกคืนการส่งต่อนี้",
                };
            }
        }

        const revoked = await revokeActiveStudentReferral({
            referralId: validated.referralId,
            revokedById: userId,
        });
        if (!revoked) {
            return {
                success: false,
                message: "การส่งต่อนี้ถูกเรียกคืนหรือปิดแล้ว",
            };
        }

        await revalidateCommitted("Student referral revocation", [
            () => revalidateStudentsCache(referral.student.schoolId, referral.studentId),
        ]);

        return { success: true, message: "เรียกคืนการส่งต่อเรียบร้อยแล้ว" };
    } catch (error) {
        return handleActionError({
            context: "Error revoking student referral:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการเรียกคืน",
            },
        });
    }
}

/**
 * Get students that the current teacher has referred out
 */
export async function getReferredOutStudents(): Promise<
    QueryResult<ReferredOutStudent[]>
> {
    try {
        const viewer = await getViewerContext();
        if (viewer.role === "class_teacher" && !viewer.advisoryClass) {
            return queryForbidden();
        }
        if (!viewer.schoolId) return queryForbidden();

        const studentScope = buildReferralStudentScope(
            viewer.schoolId,
            viewer.role === "class_teacher" ? viewer.advisoryClass : undefined,
        );

        const referrals = await prisma.studentReferral.findMany({
            where: {
                fromTeacherUserId: viewer.userId,
                revokedAt: null,
                closedAt: null,
                student: studentScope,
            },
            include: {
                student: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        class: true,
                        studentId: true,
                    },
                },
                toTeacher: {
                    select: {
                        teacher: {
                            select: { firstName: true, lastName: true },
                        },
                    },
                },
            },
            orderBy: { createdAt: "desc" },
        });

        const data = referrals.map((r) => ({
            id: r.student.id,
            firstName: r.student.firstName,
            lastName: r.student.lastName,
            class: r.student.class,
            studentId: r.student.studentId,
            toTeacherName: r.toTeacher.teacher
                ? `${r.toTeacher.teacher.firstName} ${r.toTeacher.teacher.lastName}`
                : "ไม่ทราบ",
            referralId: r.id,
            referredAt: r.createdAt,
        }));
        return data.length === 0 ? queryEmpty(data) : querySuccess(data);
    } catch (error) {
        return handleQueryError("Error getting referred out students:", error);
    }
}

/**
 * Get teachers in the same school for the referral picker
 * Excludes the current user
 *
 * Role-based filtering:
 * - school_admin: sees only other school_admins
 * - class_teacher: sees only school_admins
 */
export async function getTeachersForReferral(): Promise<
    QueryResult<TeacherPickerOption[]>
> {
    try {
        const session = await requireAuth();
        const userId = session.user.id;

        const currentUser = await prisma.user.findUnique({
            where: { id: userId },
            select: { schoolId: true },
        });

        if (!currentUser?.schoolId) return queryForbidden();

        const teachers = await prisma.teacher.findMany({
            where: {
                user: {
                    ...buildActiveReferralStaffScope(currentUser.schoolId),
                    id: { not: userId },
                },
            },
            select: {
                userId: true,
                firstName: true,
                lastName: true,
                advisoryClass: true,
            },
            orderBy: [{ advisoryClass: "asc" }, { firstName: "asc" }],
        });

        const data = teachers.map((t) => ({
            userId: t.userId,
            name: `${t.firstName} ${t.lastName}`,
            advisoryClass: t.advisoryClass,
        }));
        return data.length === 0 ? queryEmpty(data) : querySuccess(data);
    } catch (error) {
        return handleQueryError("Error getting teachers for referral:", error);
    }
}
