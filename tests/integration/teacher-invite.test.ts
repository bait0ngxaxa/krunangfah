/**
 * Integration Test: Teacher Invite
 *
 * Tests invite acceptance with atomic user+teacher creation
 * using real Prisma + mocked auth.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
    setupAuthMocks,
    mockSession,
    createMockUsers,
} from "./helpers/auth-mock";
import {
    createTestSchool,
    createTestUser,
    createTestAcademicYear,
} from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";
import { prisma } from "@/lib/database/prisma";
import { hashToken } from "@/lib/auth/token";

setupAuthMocks();

const USERS = createMockUsers("ti");

const { acceptTeacherInvite } =
    await import("@/lib/actions/teacher-invite/mutations");
const { createTeacherInvite, revokeTeacherInvite } =
    await import("@/lib/actions/teacher-invite/mutations");
const { getMyTeacherInvites } =
    await import("@/lib/actions/teacher-invite/queries");

describe("Integration: Teacher Invite", () => {
    let schoolId: string;

    beforeAll(async () => {
        const school = await createTestSchool();
        schoolId = school.id;

        USERS.schoolAdmin.schoolId = schoolId;
        await createTestUser(USERS.schoolAdmin, schoolId);
        await prisma.user.update({
            where: { id: USERS.schoolAdmin.id },
            data: { isPrimary: true },
        });

        await createTestAcademicYear({ year: 2651, semester: 1 });
    });

    afterAll(async () => {
        const invites = await prisma.teacherInvite.findMany({
            where: { invitedById: USERS.schoolAdmin.id },
        });
        for (const invite of invites) {
            const user = await prisma.user.findUnique({
                where: { email: invite.email },
            });
            if (user) {
                await prisma.teacher
                    .deleteMany({ where: { userId: user.id } })
                    .catch(() => {});
                await prisma.user
                    .delete({ where: { id: user.id } })
                    .catch(() => {});
            }
        }
        await prisma.teacherInvite
            .deleteMany({ where: { invitedById: USERS.schoolAdmin.id } })
            .catch(() => {});
        await cleanupAll();
    });

    describe("acceptTeacherInvite — Atomic Creation", () => {
        it("rejects invalid token", async () => {
            const result = await acceptTeacherInvite(
                "nonexistent-token",
                "password123",
            );
            expect(result.success).toBe(false);
        });

        it("rejects expired invite", async () => {
            const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const plainToken = `test-expired-${uid}`;
            await prisma.teacherInvite.create({
                data: {
                    token: hashToken(plainToken),
                    email: `test-expired-${uid}@test.local`,
                    firstName: "Expired",
                    lastName: "Teacher",
                    age: 30,
                    userRole: "class_teacher",
                    advisoryClass: "ม.1/1",
                    schoolId,
                    schoolRole: "ครู",
                    projectRole: "care",
                    invitedById: USERS.schoolAdmin.id,
                    expiresAt: new Date(Date.now() - 86400000),
                },
            });

            const result = await acceptTeacherInvite(
                plainToken,
                "password123",
            );
            expect(result.success).toBe(false);
        });

        it("successfully accepts invite and creates user + teacher atomically", async () => {
            const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const inviteEmail = `test-invite-${uid}@test.local`;
            const plainToken = `test-valid-invite-${uid}`;
            const roster = await prisma.schoolTeacherRoster.create({
                data: {
                    schoolId,
                    firstName: "New",
                    lastName: "Teacher",
                    email: inviteEmail,
                    age: 28,
                    userRole: "class_teacher",
                    advisoryClass: "ม.4/1",
                    schoolRole: "ครูประจำชั้น",
                    projectRole: "lead",
                    inviteSent: true,
                },
            });

            const invite = await prisma.teacherInvite.create({
                data: {
                    token: hashToken(plainToken),
                    email: inviteEmail,
                    firstName: "New",
                    lastName: "Teacher",
                    age: 28,
                    userRole: "class_teacher",
                    advisoryClass: "ม.4/1",
                    schoolId,
                    schoolRole: "ครูประจำชั้น",
                    projectRole: "lead",
                    invitedById: USERS.schoolAdmin.id,
                    rosterId: roster.id,
                    expiresAt: new Date(Date.now() + 86400000),
                },
            });

            const result = await acceptTeacherInvite(
                plainToken,
                "SecurePassword123!",
            );

            if (!result.success) {
                console.error("acceptTeacherInvite failed:", result);
            }

            expect(result.success).toBe(true);

            // Verify user was created
            const user = await prisma.user.findUnique({
                where: { email: inviteEmail },
                include: { teacher: true },
            });
            expect(user).not.toBeNull();
            expect(user!.role).toBe("class_teacher");
            expect(user!.schoolId).toBe(schoolId);

            // Verify teacher profile was created (atomic)
            expect(user!.teacher).not.toBeNull();
            expect(user!.teacher!.advisoryClass).toBe("ม.4/1");
            expect(user!.teacher!.projectRole).toBe("lead");

            // Verify invite was marked as accepted
            const updatedInvite = await prisma.teacherInvite.findUnique({
                where: { id: invite.id },
            });
            expect(updatedInvite!.acceptedAt).not.toBeNull();
            expect(updatedInvite!.rosterId).toBe(roster.id);
        });

        it("rejects already-accepted invite", async () => {
            const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const plainToken = `test-dup-${uid}`;
            await prisma.teacherInvite.create({
                data: {
                    token: hashToken(plainToken),
                    email: `test-dup-${uid}@test.local`,
                    firstName: "Dup",
                    lastName: "Teacher",
                    age: 30,
                    userRole: "class_teacher",
                    advisoryClass: "ม.5/1",
                    schoolId,
                    schoolRole: "ครู",
                    projectRole: "coordinate",
                    invitedById: USERS.schoolAdmin.id,
                    expiresAt: new Date(Date.now() + 86400000),
                    acceptedAt: new Date(),
                },
            });

            const result = await acceptTeacherInvite(
                plainToken,
                "password123",
            );
            expect(result.success).toBe(false);
        });

        it("returns a domain error when the same invite token is reused after success", async () => {
            const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const plainToken = `test-reuse-${uid}`;
            await prisma.teacherInvite.create({
                data: {
                    token: hashToken(plainToken),
                    email: `test-reuse-${uid}@test.local`,
                    firstName: "Reuse",
                    lastName: "Teacher",
                    age: 31,
                    userRole: "class_teacher",
                    advisoryClass: "ม.6/1",
                    schoolId,
                    schoolRole: "ครู",
                    projectRole: "care",
                    invitedById: USERS.schoolAdmin.id,
                    expiresAt: new Date(Date.now() + 86400000),
                },
            });

            const firstResult = await acceptTeacherInvite(
                plainToken,
                "Password123!",
            );
            expect(firstResult.success).toBe(true);

            const secondResult = await acceptTeacherInvite(
                plainToken,
                "Password123!",
            );
            expect(secondResult.success).toBe(false);
            expect(secondResult.message).toBe("คำเชิญนี้ถูกใช้งานแล้ว");
        });
    });

    describe("createTeacherInvite — Pending Invite Invariant", () => {
        it("ครูชื่อซ้ำเชื่อมและ revoke ด้วย rosterId โดยไม่กระทบกัน", async () => {
            mockSession(USERS.schoolAdmin);
            const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const rosters = await Promise.all(
                ["first", "second"].map((suffix, index) =>
                    prisma.schoolTeacherRoster.create({
                        data: {
                            schoolId,
                            firstName: "ชื่อซ้ำ",
                            lastName: "นามสกุลซ้ำ",
                            email: `same-name-${suffix}-${uid}@test.local`,
                            age: 30 + index,
                            userRole: "class_teacher",
                            advisoryClass: `ม.1/${index + 1}`,
                            schoolRole: "ครู",
                            projectRole: "care",
                        },
                    }),
                ),
            );

            const results = await Promise.all(
                rosters.map((roster) =>
                    createTeacherInvite(
                        {
                            email: roster.email!,
                            firstName: roster.firstName,
                            lastName: roster.lastName,
                            age: String(roster.age),
                            userRole: "class_teacher",
                            advisoryClass: roster.advisoryClass,
                            schoolRole: roster.schoolRole,
                            projectRole: "care",
                        },
                        roster.id,
                        roster.updatedAt,
                    ),
                ),
            );

            expect(results.every((result) => result.success)).toBe(true);
            expect(results.map((result) => result.invite?.rosterId)).toEqual(
                rosters.map((roster) => roster.id),
            );

            await revokeTeacherInvite(results[0].invite!.id, results[0].invite!.expiresAt);
            const updatedRosters = await prisma.schoolTeacherRoster.findMany({
                where: { id: { in: rosters.map((roster) => roster.id) } },
                orderBy: { email: "asc" },
            });
            const inviteSentById = new Map(
                updatedRosters.map((roster) => [roster.id, roster.inviteSent]),
            );
            expect(inviteSentById.get(rosters[0].id)).toBe(false);
            expect(inviteSentById.get(rosters[1].id)).toBe(true);
        });

        it("สร้าง invite และ mark roster เดียวกันใน transaction เดียว", async () => {
            mockSession(USERS.schoolAdmin);
            const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const roster = await prisma.schoolTeacherRoster.create({
                data: {
                    schoolId,
                    firstName: "ชื่อซ้ำ",
                    lastName: "นามสกุลซ้ำ",
                    email: `linked-${uid}@test.local`,
                    age: 30,
                    userRole: "class_teacher",
                    advisoryClass: "ม.1/1",
                    schoolRole: "ครู",
                    projectRole: "care",
                },
            });

            const result = await createTeacherInvite(
                {
                    email: roster.email!,
                    firstName: roster.firstName,
                    lastName: roster.lastName,
                    age: String(roster.age),
                    userRole: "class_teacher",
                    advisoryClass: roster.advisoryClass,
                    schoolRole: roster.schoolRole,
                    projectRole: "care",
                },
                roster.id,
                roster.updatedAt,
            );

            expect(result.success).toBe(true);
            const updatedRoster = await prisma.schoolTeacherRoster.findUnique({
                where: { id: roster.id },
            });
            expect(updatedRoster?.inviteSent).toBe(true);

            if (result.invite?.id) {
                await revokeTeacherInvite(result.invite.id, result.invite.expiresAt);
            }
        });

        it("rejects creating a second active pending invite for the same email", async () => {
            mockSession(USERS.schoolAdmin);
            const inviteEmail = `duplicate-${Date.now()}@test.local`;

            const firstResult = await createTeacherInvite({
                email: inviteEmail,
                firstName: "First",
                lastName: "Invite",
                age: "29",
                userRole: "class_teacher",
                advisoryClass: "ม.1/1",
                schoolRole: "ครู",
                projectRole: "care",
            });
            expect(firstResult.success).toBe(true);
            if (!firstResult.success) {
                throw new Error("expected teacher invite creation to succeed");
            }
            const plainToken = firstResult.inviteLink?.split("/").at(-1) ?? "";
            const dbInvite = await prisma.teacherInvite.findFirst({
                where: { email: inviteEmail },
                select: { token: true },
            });
            expect(dbInvite?.token).toBe(hashToken(plainToken));
            expect(dbInvite?.token).not.toBe(plainToken);
            expect(firstResult.invite?.token).toBe("");

            const secondResult = await createTeacherInvite({
                email: inviteEmail,
                firstName: "Second",
                lastName: "Invite",
                age: "30",
                userRole: "class_teacher",
                advisoryClass: "ม.1/2",
                schoolRole: "ครู",
                projectRole: "lead",
            });
            expect(secondResult.success).toBe(false);
            expect(secondResult.message).toBe(
                "มีคำเชิญที่รอดำเนินการสำหรับอีเมลนี้แล้ว",
            );

            const inviteCount = await prisma.teacherInvite.count({
                where: {
                    email: inviteEmail,
                    acceptedAt: null,
                },
            });
            expect(inviteCount).toBe(1);
        });

        it("reissues an expired pending invite without creating a duplicate row", async () => {
            mockSession(USERS.schoolAdmin);
            const inviteEmail = `expired-${Date.now()}@test.local`;
            const roster = await prisma.schoolTeacherRoster.create({
                data: {
                    schoolId,
                    firstName: "Expired",
                    lastName: "Invite",
                    email: inviteEmail,
                    age: 30,
                    userRole: "class_teacher",
                    advisoryClass: "ม.2/1",
                    schoolRole: "ครู",
                    projectRole: "care",
                },
            });

            const expiredInvite = await prisma.teacherInvite.create({
                data: {
                    token: hashToken(`expired-token-${Date.now()}`),
                    email: inviteEmail,
                    firstName: "Expired",
                    lastName: "Invite",
                    age: 30,
                    userRole: "class_teacher",
                    advisoryClass: "ม.2/1",
                    schoolId,
                    schoolRole: "ครู",
                    projectRole: "care",
                    invitedById: USERS.schoolAdmin.id,
                    rosterId: roster.id,
                    expiresAt: new Date(Date.now() - 86400000),
                },
            });

            const result = await createTeacherInvite(
                {
                    email: inviteEmail,
                    firstName: "Reissued",
                    lastName: "Invite",
                    age: "32",
                    userRole: "class_teacher",
                    advisoryClass: "ม.2/2",
                    schoolRole: "ครูประจำชั้น",
                    projectRole: "lead",
                },
                roster.id,
                roster.updatedAt,
            );
            expect(result.success).toBe(true);

            const invites = await prisma.teacherInvite.findMany({
                where: { email: inviteEmail },
                orderBy: { createdAt: "asc" },
            });
            expect(invites).toHaveLength(1);
            expect(invites[0].id).toBe(expiredInvite.id);
            expect(invites[0].firstName).toBe("Reissued");
            expect(invites[0].acceptedAt).toBeNull();
            expect(invites[0].rosterId).toBe(roster.id);
            expect(invites[0].expiresAt.getTime()).toBeGreaterThan(Date.now());
        });
    });

    describe("getMyTeacherInvites — Stale JWT fallback", () => {
        it("returns invites even when JWT has no schoolId (onboarding flow)", async () => {
            const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

            // Create an invite in the DB for this school
            await prisma.teacherInvite.create({
                data: {
                    token: hashToken(`test-stale-jwt-${uid}`),
                    email: `test-stale-${uid}@test.local`,
                    firstName: "StaleJWT",
                    lastName: "Teacher",
                    age: 25,
                    userRole: "class_teacher",
                    advisoryClass: "ม.2/1",
                    schoolId,
                    schoolRole: "ครู",
                    projectRole: "care",
                    invitedById: USERS.schoolAdmin.id,
                    expiresAt: new Date(Date.now() + 86400000),
                },
            });

            // Simulate stale JWT: schoolId is undefined (just after onboarding)
            mockSession({
                ...USERS.schoolAdmin,
                schoolId: undefined,
            });

            const result = await getMyTeacherInvites();

            expect(result.status).toBe("success");
            if (result.status !== "success") {
                throw new Error("Expected invites");
            }
            expect(result.data.length).toBeGreaterThanOrEqual(1);
            expect(
                result.data.some((inv) => inv.firstName === "StaleJWT"),
            ).toBe(true);
            expect(result.data.every((inv) => inv.token === "")).toBe(true);
        });

        it("returns invites normally when JWT has schoolId", async () => {
            // Restore normal session with schoolId
            mockSession(USERS.schoolAdmin);

            const result = await getMyTeacherInvites();

            expect(result.status).toBe("success");
            if (result.status !== "success") {
                throw new Error("Expected invites");
            }
            expect(result.data.length).toBeGreaterThanOrEqual(1);
        });
    });
});
