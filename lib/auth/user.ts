/**
 * User management - สร้าง/ค้นหา/จัดการข้อมูลผู้ใช้
 *
 * ฟังก์ชันที่เกี่ยวกับ User record ใน database
 * สำหรับ session/auth ให้ใช้ @/lib/auth/session แทน
 */

import { hash } from "bcryptjs";
import { lockEmail } from "@/lib/database/email-lock";
import { prisma } from "@/lib/database/prisma";
import { normalizeEmail } from "@/lib/utils/email";
import { logError } from "@/lib/utils/logging";
import type {
    ExtendedUser,
    SignUpCredentials,
    AuthResponse,
} from "@/types/auth.types";

/**
 * Hash password using bcrypt
 * @param password - Plain text password
 * @returns Hashed password
 */
export async function hashPassword(password: string): Promise<string> {
    return await hash(password, 12);
}

/**
 * Create a new user (Basic registration with email + password only)
 * School and teacher profile will be created later via TeacherProfileForm
 * @param credentials - User credentials (email + password)
 * @returns Authentication response
 */
export async function createUser(
    credentials: SignUpCredentials,
): Promise<AuthResponse> {
    try {
        const email = normalizeEmail(credentials.email);

        const hashedPassword = await hashPassword(credentials.password);
        const user = await prisma.$transaction(async (tx) => {
            await lockEmail(tx, email);
            // Check if user already exists
            const existingUser = await tx.user.findUnique({
                where: { email },
            });

            if (existingUser) return null;

            // Check if email is in system_admin whitelist
            const isWhitelisted = await tx.systemAdminWhitelist.findUnique({
                where: { email, isActive: true },
            });

            // Create user with basic info only (no name, no school yet)
            // Name and school will be set when creating Teacher profile
            return tx.user.create({
                data: {
                    email,
                    password: hashedPassword,
                    role: isWhitelisted ? "system_admin" : "school_admin",
                },
            });
        });
        if (!user) return { success: false, message: "อีเมลนี้ถูกใช้งานแล้ว" };

        return {
            success: true,
            message: "สร้างบัญชีผู้ใช้สำเร็จ กรุณาสร้างโปรไฟล์ของคุณ",
            user: {
                id: user.id,
                email: user.email,
                name: user.name,
                image: user.image,
                role: user.role as ExtendedUser["role"],
                emailVerified: user.emailVerified,
                createdAt: user.createdAt,
                updatedAt: user.updatedAt,
            },
        };
    } catch (error) {
        logError("Create user error:", error);
        return {
            success: false,
            message: "เกิดข้อผิดพลาดในการสร้างบัญชีผู้ใช้",
        };
    }
}

/**
 * Get user by ID
 * @param userId - User ID
 * @returns User object or null
 */
export async function getUserById(
    userId: string,
): Promise<ExtendedUser | null> {
    try {
        const user = await prisma.user.findUnique({
            where: { id: userId },
        });

        if (!user || user.deletedAt) {
            return null;
        }

        return {
            id: user.id,
            email: user.email,
            name: user.name,
            image: user.image,
            role: user.role as ExtendedUser["role"],
            emailVerified: user.emailVerified,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt,
        };
    } catch (error) {
        logError("Get user by ID error:", error);
        return null;
    }
}
