"use server";

import { Prisma } from "@prisma/client";
import { lockEmail } from "@/lib/database/email-lock";
import { prisma } from "@/lib/database/prisma";
import { requireAuth } from "@/lib/auth/session";
import {
    canCreateTeacherInvite,
    canRevokeTeacherInvite,
} from "@/lib/auth/teacher-management-policy";
import { generateInviteToken, hashToken } from "@/lib/auth/token";
import { revalidateInvitePath } from "../invite-cache";
import { normalizeClassName } from "@/lib/utils/class-normalizer";
import { normalizeEmail } from "@/lib/utils/email";
import type { TeacherInviteFormData } from "@/lib/validations/teacher-invite.validation";
import { teacherInviteSchema } from "@/lib/validations/teacher-invite.validation";
import type { InviteResponse } from "./types";
import { lockSchool, lockSchoolActor } from "../school-mutation-lock";
import { handleActionError } from "../error-handler";
import {
    acceptInvite,
    type AcceptedInviteContext,
    type InviteAcceptanceResponse,
} from "@/lib/services/invite-acceptance.service";

async function lockIssuanceScope(
    tx: Prisma.TransactionClient,
    normalizedEmail: string,
    schoolId: string,
): Promise<string[] | null> {
    await lockEmail(tx, normalizedEmail);
    // Routing hint only. A revoke or disable may clear it before
    // both school locks are held. Never extend this set out of order.
    const source = await tx.teacherInvite.findFirst({
        where: { email: normalizedEmail, acceptedAt: null, expiresAt: { lte: new Date() } },
        select: { schoolId: true },
    });
    const schools = source && source.schoolId !== schoolId
        ? [source.schoolId, schoolId].sort()
        : [schoolId];
    let enabled = false;
    for (const id of schools) {
        const active = await lockSchool(tx, id);
        if (id === schoolId) enabled = active;
    }
    return enabled ? schools : null;
}

async function reconcileRoster(
    tx: Prisma.TransactionClient,
    schoolId: string,
    rosterId: string,
): Promise<void> {
    await tx.schoolTeacherRoster.updateMany({
        where: {
            id: rosterId,
            schoolId,
            teacherInvites: {
                none: { OR: [{ acceptedAt: { not: null } }, { expiresAt: { gt: new Date() } }] },
            },
        },
        data: { inviteSent: false },
    });
}

/**
 * สร้าง invite สำหรับครูผู้ดูแล
 */
export async function createTeacherInvite(
    input: TeacherInviteFormData,
    rosterId?: string,
    rosterUpdatedAt?: Date,
): Promise<InviteResponse> {
    try {
        const session = await requireAuth();
        const userId = session.user.id;

        if (!canCreateTeacherInvite(session.user)) {
            return {
                success: false,
                message: "ไม่มีสิทธิ์สร้างคำเชิญ",
            };
        }

        // Use creator schoolId as invite scope.
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { schoolId: true },
        });

        if (!user?.schoolId) {
            return {
                success: false,
                message: "คุณยังไม่ได้เชื่อมต่อกับโรงเรียน",
            };
        }

        const parsed = teacherInviteSchema.safeParse(input);
        if (!parsed.success) {
            return {
                success: false,
                message: parsed.error.issues[0]?.message ?? "ข้อมูลคำเชิญไม่ถูกต้อง",
            };
        }

        const data = parsed.data;
        const normalizedEmail = normalizeEmail(data.email);
        const schoolId = user.schoolId;

        // Token is single-use and must be unguessable.
        const token = generateInviteToken();
        const tokenHash = hashToken(token);

        // Invite expires in 7 days.
        const invite = await prisma.$transaction(async (tx) => {
            const schools = await lockIssuanceScope(tx, normalizedEmail, schoolId);
            if (!schools) {
                return { success: false, message: "ไม่พบโรงเรียนที่เปิดใช้งาน" };
            }
            const actor = await lockSchoolActor(tx, userId);
            if (
                !actor ||
                actor.schoolId !== schoolId ||
                !canCreateTeacherInvite(actor) ||
                (session.user.schoolId && session.user.schoolId !== schoolId)
            ) {
                return { success: false, message: "ไม่มีสิทธิ์สร้างคำเชิญ" };
            }
            if (
                rosterId !== undefined &&
                (!rosterId || !(rosterUpdatedAt instanceof Date) || !Number.isFinite(rosterUpdatedAt.getTime()))
            ) {
                return { success: false, message: "กรุณาเลือกครูจากรายชื่ออีกครั้ง" };
            }
            const roster = rosterId
                ? await tx.schoolTeacherRoster.findFirst({
                      where: { id: rosterId, schoolId, updatedAt: rosterUpdatedAt },
                      select: { id: true, email: true },
                  })
                : null;

            if (
                rosterId &&
                (!roster ||
                    !roster.email ||
                    normalizeEmail(roster.email) !== normalizedEmail)
            ) {
                return {
                    success: false,
                    message: "ไม่พบรายชื่อครูที่ตรงกับคำเชิญ",
                } satisfies InviteResponse;
            }

            const existingUser = await tx.user.findUnique({
                where: { email: normalizedEmail },
                select: { id: true },
            });

            if (existingUser) {
                return {
                    success: false,
                    message: "อีเมลนี้มีผู้ใช้งานแล้ว",
                } satisfies InviteResponse;
            }

            const now = new Date();
            const inviteIdentityWhere = rosterId
                ? { OR: [{ rosterId }, { email: normalizedEmail }] }
                : { email: normalizedEmail };

            const activeInvite = await tx.teacherInvite.findFirst({
                where: {
                    acceptedAt: null,
                    expiresAt: { gt: now },
                    ...inviteIdentityWhere,
                },
                select: {
                    id: true,
                    expiresAt: true,
                },
            });

            if (activeInvite && activeInvite.expiresAt > now) {
                return {
                    success: false,
                    message: "มีคำเชิญที่รอดำเนินการสำหรับอีเมลนี้แล้ว",
                } satisfies InviteResponse;
            }

            // Even expired rows occupy the global partial unique index.
            // Prefer the email match over an old address on the same roster.
            const expired = { acceptedAt: null, expiresAt: { lte: now } };
            const select = { id: true, schoolId: true, rosterId: true, expiresAt: true };
            const existingInvite = await tx.teacherInvite.findFirst({
                where: { ...expired, email: normalizedEmail },
                select,
            }) ?? (rosterId ? await tx.teacherInvite.findFirst({
                where: { ...expired, schoolId, rosterId },
                orderBy: { expiresAt: "desc" },
                select,
            }) : null);

            if (existingInvite && !schools.includes(existingInvite.schoolId)) {
                return { success: false, message: "คำเชิญเปลี่ยนแปลง กรุณาโหลดรายการใหม่" };
            }

            const expiresAt = new Date();
            expiresAt.setDate(expiresAt.getDate() + 7);

            const inviteData = {
                token: tokenHash,
                email: normalizedEmail,
                firstName: data.firstName,
                lastName: data.lastName,
                age: Number(data.age),
                userRole: data.userRole,
                advisoryClass: normalizeClassName(data.advisoryClass),
                schoolId,
                schoolRole: data.schoolRole,
                projectRole: data.projectRole,
                invitedById: userId,
                rosterId: roster?.id ?? null,
                expiresAt,
            };

            if (existingInvite && existingInvite.schoolId !== schoolId) {
                await tx.teacherInvite.delete({
                    where: {
                        id: existingInvite.id,
                        schoolId: existingInvite.schoolId,
                        rosterId: existingInvite.rosterId,
                        email: normalizedEmail,
                        acceptedAt: null,
                        expiresAt: existingInvite.expiresAt,
                    },
                });
                if (existingInvite.rosterId) {
                    await reconcileRoster(tx, existingInvite.schoolId, existingInvite.rosterId);
                }
            }

            const persistedInvite = existingInvite?.schoolId === schoolId
                ? await tx.teacherInvite.update({
                      where: { id: existingInvite.id, schoolId, acceptedAt: null, expiresAt: existingInvite.expiresAt },
                      data: inviteData,
                      include: {
                          school: true,
                      },
                  })
                : await tx.teacherInvite.create({
                      data: inviteData,
                      include: {
                          school: true,
                      },
                  });

            if (
                existingInvite?.schoolId === schoolId &&
                existingInvite.rosterId &&
                existingInvite.rosterId !== roster?.id
            ) {
                await reconcileRoster(tx, schoolId, existingInvite.rosterId);
            }
            if (roster) {
                await tx.schoolTeacherRoster.update({
                    where: { id: roster.id },
                    data: { inviteSent: true },
                });
            }

            return {
                success: true,
                message: "สร้างคำเชิญสำเร็จ",
                invite: { ...persistedInvite, token: "" },
                inviteLink: process.env.NEXTAUTH_URL
                    ? `${process.env.NEXTAUTH_URL}/invite/${token}`
                    : `/invite/${token}`,
            } satisfies InviteResponse;
        });

        if (!invite.success) {
            return invite;
        }

        revalidateInvitePath("/teachers/add");
        return invite;
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
            return { success: false, message: "คำเชิญเปลี่ยนแปลง กรุณาโหลดรายการใหม่" };
        }
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            return {
                success: false,
                message: "มีคำเชิญที่รอดำเนินการสำหรับอีเมลนี้แล้ว",
            };
        }

        return handleActionError({
            context: "Create teacher invite error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการสร้างคำเชิญ",
            },
        });
    }
}

async function checkTeacherInviteToken(
    tokenHash: string,
    now: Date,
): Promise<InviteAcceptanceResponse | null> {
    const invite = await prisma.teacherInvite.findUnique({
        where: { token: tokenHash },
        select: { acceptedAt: true, expiresAt: true },
    });
    if (!invite) return { success: false, message: "ไม่พบคำเชิญ" };
    if (invite.acceptedAt) {
        return { success: false, message: "คำเชิญนี้ถูกใช้งานแล้ว" };
    }
    if (invite.expiresAt <= now) {
        return { success: false, message: "คำเชิญหมดอายุแล้ว" };
    }
    return null;
}

async function acceptClaimedTeacherInvite(
    context: AcceptedInviteContext,
): Promise<InviteResponse> {
    return prisma.$transaction(async (tx) => {
        const target = await tx.teacherInvite.findUnique({
            where: { token: context.tokenHash },
            select: { id: true, email: true, schoolId: true },
        });
        if (!target) return { success: false, message: "ไม่พบคำเชิญ" };
        await lockEmail(tx, target.email);
        if (!(await lockSchool(tx, target.schoolId))) {
            return { success: false, message: "ไม่พบคำเชิญหรือโรงเรียนถูกปิดใช้งาน" };
        }
        if (await tx.user.findUnique({
            where: { email: normalizeEmail(target.email) },
            select: { id: true },
        })) {
            return { success: false, message: "อีเมลนี้มีผู้ใช้งานแล้ว" };
        }
        const claimResult = await tx.teacherInvite.updateMany({
            where: {
                token: context.tokenHash,
                id: target.id,
                email: target.email,
                schoolId: target.schoolId,
                acceptedAt: null,
                expiresAt: { gt: new Date() },
            },
            data: { acceptedAt: new Date() },
        });

        if (claimResult.count === 0) {
            const inviteState = await tx.teacherInvite.findUnique({
                where: { token: context.tokenHash },
                select: {
                    id: true,
                    acceptedAt: true,
                    expiresAt: true,
                },
            });

            if (!inviteState) {
                return { success: false, message: "ไม่พบคำเชิญ" };
            }

            if (inviteState.acceptedAt) {
                return { success: false, message: "คำเชิญนี้ถูกใช้งานแล้ว" };
            }

            return { success: false, message: "คำเชิญหมดอายุแล้ว" };
        }

        const invite = await tx.teacherInvite.findUnique({
            where: { token: context.tokenHash },
        });

        if (!invite) throw new Error("Claimed teacher invite missing");

        const user = await tx.user.create({
            data: {
                email: normalizeEmail(invite.email),
                name: `${invite.firstName} ${invite.lastName}`,
                password: context.hashedPassword,
                role: invite.userRole,
                schoolId: invite.schoolId,
            },
        });

        await tx.teacher.create({
            data: {
                userId: user.id,
                firstName: invite.firstName,
                lastName: invite.lastName,
                age: invite.age,
                advisoryClass: invite.advisoryClass,
                schoolRole: invite.schoolRole,
                projectRole: invite.projectRole,
            },
        });

        return {
            success: true,
            message: "ลงทะเบียนสำเร็จ กรุณาเข้าสู่ระบบ",
        };
    });
}

/**
 * ยอมรับคำเชิญและสร้าง account
 */
export async function acceptTeacherInvite(
    token: string,
    password: string,
): Promise<InviteResponse> {
    try {
        return await acceptInvite({
            token,
            password,
            checkToken: checkTeacherInviteToken,
            accept: acceptClaimedTeacherInvite,
        });
    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            return {
                success: false,
                message: "อีเมลนี้มีผู้ใช้งานแล้ว",
            };
        }

        return handleActionError({
            context: "Accept teacher invite error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการลงทะเบียน",
            },
        });
    }
}

/**
 * ยกเลิกคำเชิญครู (ลบออก)
 * primary school_admin สามารถยกเลิก invite ของโรงเรียนตัวเอง
 * system_admin สามารถยกเลิก invite ไหนก็ได้
 */
export async function revokeTeacherInvite(
    inviteId: string,
    expectedExpiry: Date,
): Promise<InviteResponse> {
    try {
        const session = await requireAuth();

        const invite = await prisma.teacherInvite.findUnique({
            where: { id: inviteId },
            select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                acceptedAt: true,
                schoolId: true,
                rosterId: true,
            },
        });

        if (!invite) {
            return { success: false, message: "ไม่พบคำเชิญ" };
        }

        if (invite.acceptedAt) {
            return {
                success: false,
                message: "คำเชิญนี้ถูกใช้งานแล้ว ไม่สามารถยกเลิกได้",
            };
        }

        // Access control: system_admin (any invite) OR primary school_admin (same school only).
        const isSameSchool = session.user.schoolId === invite.schoolId;
        const canRevoke = canRevokeTeacherInvite(session.user);
        const hasInviteScope =
            session.user.role === "system_admin" || isSameSchool;

        if (!canRevoke || !hasInviteScope) {
            return { success: false, message: "ไม่มีสิทธิ์ยกเลิกคำเชิญ" };
        }

        if (!(expectedExpiry instanceof Date) || !Number.isFinite(expectedExpiry.getTime())) {
            return { success: false, message: "กรุณาโหลดรายการคำเชิญใหม่" };
        }
        const revoked = await prisma.$transaction(async (tx) => {
            await lockSchool(tx, invite.schoolId);
            const actor = await lockSchoolActor(tx, session.user.id);
            if (
                !actor ||
                !canRevokeTeacherInvite(actor) ||
                (actor.role !== "system_admin" && actor.schoolId !== invite.schoolId)
            ) {
                return false;
            }
            // Reissue keeps the ID but always advances the expired deadline.
            const deleted = await tx.teacherInvite.deleteMany({
                where: {
                    id: inviteId,
                    schoolId: invite.schoolId,
                    acceptedAt: null,
                    expiresAt: expectedExpiry,
                    rosterId: invite.rosterId,
                },
            });
            if (deleted.count !== 1) return false;
            if (invite.rosterId) {
                await reconcileRoster(tx, invite.schoolId, invite.rosterId);
            }
            return true;
        });
        if (!revoked) {
            return { success: false, message: "คำเชิญเปลี่ยนแปลงหรือถูกใช้แล้ว กรุณาโหลดรายการใหม่" };
        }

        revalidateInvitePath("/teachers/add");

        return {
            success: true,
            message: `ยกเลิกคำเชิญสำหรับ "${invite.email}" สำเร็จ`,
        };
    } catch (error) {
        return handleActionError({
            context: "Revoke teacher invite error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการยกเลิกคำเชิญ",
            },
        });
    }
}
