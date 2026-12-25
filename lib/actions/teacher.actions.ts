"use server";

import { prisma } from "@/lib/database/prisma";
import { requireAuth } from "@/lib/auth/session";
import { revalidatePath } from "next/cache";
import { normalizeClassName } from "@/lib/utils/class-normalizer";
import { teacherProfileSchema } from "@/lib/validations/teacher.validation";
import { revalidateDashboardCache } from "./dashboard/cache";
import { handleActionError, handleQueryError } from "./error-handler";
import { revalidateCommitted } from "./post-commit-revalidation";
import {
    queryForbidden,
    queryNotFound,
    querySuccess,
    type QueryResult,
} from "./query-result";
import type {
    CreateTeacherInput,
    CurrentTeacherProfile,
    TeacherResponse,
    TeacherProfile,
} from "@/types/teacher.types";

export async function getTeacherProfile(
    userId: string,
): Promise<QueryResult<TeacherProfile>> {
    try {
        const session = await requireAuth();

        // Only allow viewing own profile, or system_admin can view any
        if (
            session.user.role !== "system_admin" &&
            session.user.id !== userId
        ) {
            return queryForbidden("ไม่มีสิทธิ์เข้าถึงโปรไฟล์ครูนี้");
        }

        const teacher = await prisma.teacher.findUnique({
            where: { userId },
        });
        return teacher
            ? querySuccess(teacher)
            : queryNotFound<TeacherProfile>("ไม่พบโปรไฟล์ครู");
    } catch (error) {
        return handleQueryError("Get teacher profile error:", error);
    }
}

/**
 * Get current teacher's profile with role (for client components)
 * Replaces /api/teacher/profile
 */
export async function getCurrentTeacherProfile(): Promise<
    QueryResult<CurrentTeacherProfile>
> {
    try {
        const session = await requireAuth();
        const userId = session.user.id;

        const teacher = await prisma.teacher.findUnique({
            where: { userId },
            select: {
                advisoryClass: true,
                user: {
                    select: {
                        role: true,
                    },
                },
            },
        });

        if (!teacher) {
            return queryNotFound<CurrentTeacherProfile>("ไม่พบโปรไฟล์ครู");
        }

        return querySuccess({
            advisoryClass: teacher.advisoryClass,
            user: {
                role: teacher.user.role,
            },
        });
    } catch (error) {
        return handleQueryError("Get current teacher profile error:", error);
    }
}

export async function createTeacherProfile(
    input: CreateTeacherInput,
): Promise<TeacherResponse> {
    try {
        // Validate input
        const validated = teacherProfileSchema.parse(input);

        const session = await requireAuth();
        const userId = session.user.id;

        // Check if already has teacher profile
        const existing = await prisma.teacher.findUnique({
            where: { userId },
        });

        if (existing) {
            return {
                success: false,
                message: "คุณมีโปรไฟล์ครูแล้ว",
            };
        }

        // Update user name and create teacher profile in one transaction
        // Note: schoolId is NOT required here — school setup happens AFTER teacher profile
        const teacher = await prisma.$transaction(async (tx) => {
            await tx.user.update({
                where: { id: userId },
                data: {
                    name: `${validated.firstName} ${validated.lastName}`,
                },
            });

            // 2. Create teacher profile
            return tx.teacher.create({
                data: {
                    userId,
                    firstName: validated.firstName,
                    lastName: validated.lastName,
                    age: validated.age,
                    advisoryClass: normalizeClassName(validated.advisoryClass),
                    schoolRole: validated.schoolRole,
                    projectRole: validated.projectRole,
                },
                include: {
                    user: {
                        include: { school: true },
                    },
                },
            });
        });

        // Revalidate dashboard data cache + page
        await revalidateCommitted("Teacher profile creation", [
            () => revalidateDashboardCache(),
            () => revalidatePath("/dashboard"),
        ]);

        return {
            success: true,
            message: "สร้างโปรไฟล์ครูสำเร็จ",
            teacher: {
                ...teacher,
                school: teacher.user.school ?? undefined,
            },
            newRole: session.user.role,
        };
    } catch (error) {
        return handleActionError({
            context: "Create teacher profile error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการสร้างโปรไฟล์ครู",
            },
        });
    }
}
