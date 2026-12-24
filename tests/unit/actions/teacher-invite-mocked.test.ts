import { describe, it, expect, vi, beforeEach } from "vitest";
import {
    createTeacherInvite,
    acceptTeacherInvite,
    revokeTeacherInvite,
} from "@/lib/actions/teacher-invite/mutations";
import {
    getTeacherInvite,
    getMyTeacherInvites,
} from "@/lib/actions/teacher-invite/queries";
import { prisma } from "@/lib/database/prisma";
import { requireAuth } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/user";
import { revalidatePath } from "next/cache";
import type { TeacherInviteFormData } from "@/lib/validations/teacher-invite.validation";

const prismaMocks = vi.hoisted(() => ({
    mockUserFindUnique: vi.fn(),
    mockUserCreate: vi.fn(),
    mockTeacherInviteFindFirst: vi.fn(),
    mockTeacherInviteFindUnique: vi.fn(),
    mockTeacherInviteCreate: vi.fn(),
    mockTeacherInviteFindMany: vi.fn(),
    mockTeacherInviteUpdate: vi.fn(),
    mockTeacherInviteUpdateMany: vi.fn(),
    mockTeacherInviteDelete: vi.fn(),
    mockTeacherCreate: vi.fn(),
    mockRosterFindFirst: vi.fn(),
    mockRosterUpdate: vi.fn(),
    mockRosterUpdateMany: vi.fn(),
}));

const rateLimitMocks = vi.hoisted(() => ({
    check: vi.fn(),
}));

// Mock external dependencies
vi.mock("@/lib/database/prisma", () => ({
    prisma: {
        user: {
            findUnique: prismaMocks.mockUserFindUnique,
            create: prismaMocks.mockUserCreate,
        },
        teacherInvite: {
            findFirst: prismaMocks.mockTeacherInviteFindFirst,
            findUnique: prismaMocks.mockTeacherInviteFindUnique,
            create: prismaMocks.mockTeacherInviteCreate,
            findMany: prismaMocks.mockTeacherInviteFindMany,
            update: prismaMocks.mockTeacherInviteUpdate,
            updateMany: prismaMocks.mockTeacherInviteUpdateMany,
            deleteMany: prismaMocks.mockTeacherInviteDelete,
        },
        teacher: {
            create: prismaMocks.mockTeacherCreate,
        },
        schoolTeacherRoster: {
            findFirst: prismaMocks.mockRosterFindFirst,
            update: prismaMocks.mockRosterUpdate,
            updateMany: prismaMocks.mockRosterUpdateMany,
        },
        $transaction: vi.fn(async (callback) =>
            callback({
                $executeRaw: vi.fn(),
                $queryRaw: vi.fn()
                    .mockResolvedValueOnce([{ disabledAt: null }])
                    .mockResolvedValueOnce([{ schoolId: "s1", role: "school_admin", isPrimary: true }]),
                user: {
                    findUnique: prismaMocks.mockUserFindUnique,
                    create: prismaMocks.mockUserCreate,
                },
                teacher: {
                    create: prismaMocks.mockTeacherCreate,
                },
                teacherInvite: {
                    findFirst: prismaMocks.mockTeacherInviteFindFirst,
                    findUnique: prismaMocks.mockTeacherInviteFindUnique,
                    create: prismaMocks.mockTeacherInviteCreate,
                    update: prismaMocks.mockTeacherInviteUpdate,
                    updateMany: prismaMocks.mockTeacherInviteUpdateMany,
                    deleteMany: prismaMocks.mockTeacherInviteDelete,
                },
                schoolTeacherRoster: {
                    findFirst: prismaMocks.mockRosterFindFirst,
                    update: prismaMocks.mockRosterUpdate,
                    updateMany: prismaMocks.mockRosterUpdateMany,
                },
            }),
        ),
    },
}));

vi.mock("@/lib/auth/session", () => ({
    requireAuth: vi.fn(),
}));

vi.mock("@/lib/auth/user", () => ({
    hashPassword: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
    createRateLimiter: () => ({ check: rateLimitMocks.check }),
    extractRateLimitKey: () => "request-key",
    TRUSTED_PROXY_HEADERS: { trustProxyHeaders: true },
}));

vi.mock("next/headers", () => ({
    headers: async () => ({ get: () => "127.0.0.1" }),
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
    updateTag: vi.fn(),
}));

// Provide some valid base input
const baseInput: TeacherInviteFormData = {
    email: "test@example.com",
    firstName: "สมชาย",
    lastName: "ใจดี",
    age: "30",
    userRole: "class_teacher",
    advisoryClass: "ม.1/1",
    schoolRole: "ครูประจำคลาส",
    projectRole: "lead",
};

describe("Mocked Teacher Invite Actions (Coverage Run)", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        rateLimitMocks.check.mockResolvedValue({
            allowed: true,
            limit: 8,
            remaining: 7,
            resetAt: Date.now() + 60_000,
            retryAfterSeconds: 0,
        });
    });

    describe("createTeacherInvite", () => {
        it("fails if user is class_teacher (unauthorized)", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { id: "u1", role: "class_teacher", schoolId: "s1" },
            } as any);

            const res = await createTeacherInvite(baseInput);

            expect(res.success).toBe(false);
            expect(res.message).toBe("ไม่มีสิทธิ์สร้างคำเชิญ");
        });

        it("fails if user has no schoolId", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { id: "u1", role: "school_admin" },
            } as any);
            vi.mocked(prisma.user.findUnique).mockResolvedValue({
                schoolId: null,
            } as any);

            const res = await createTeacherInvite(baseInput);

            expect(res.success).toBe(false);
            expect(res.message).toBe("คุณยังไม่ได้เชื่อมต่อกับโรงเรียน");
        });

        it("fails if email already exists as a user", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { id: "u1", role: "school_admin" },
            } as any);
            vi.mocked(prisma.user.findUnique)
                .mockResolvedValueOnce({ schoolId: "s1" } as any)
                .mockResolvedValueOnce({ id: "exist", email: "x" } as any);

            const res = await createTeacherInvite(baseInput);

            expect(res.success).toBe(false);
            expect(res.message).toBe("อีเมลนี้มีผู้ใช้งานแล้ว");
        });

        it("fails if pending invite already exists", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { id: "u1", role: "school_admin" },
            } as any);
            vi.mocked(prisma.user.findUnique)
                .mockResolvedValueOnce({ schoolId: "s1" } as any)
                .mockResolvedValueOnce(null as any);
            vi.mocked(prisma.teacherInvite.findFirst).mockResolvedValue({
                id: "pending-inv",
                schoolId: "s1",
                expiresAt: new Date(Date.now() + 10000),
            } as any);

            const res = await createTeacherInvite(baseInput);

            expect(res.success).toBe(false);
            expect(res.message).toBe(
                "มีคำเชิญที่รอดำเนินการสำหรับอีเมลนี้แล้ว",
            );
        });

        it("rejects a roster invite when a legacy pending invite uses the same email", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { id: "u1", role: "school_admin" },
            } as any);
            vi.mocked(prisma.user.findUnique)
                .mockResolvedValueOnce({ schoolId: "s1" } as any)
                .mockResolvedValueOnce(null as any);
            prismaMocks.mockRosterFindFirst.mockResolvedValue({
                id: "roster-1",
                email: baseInput.email,
            } as any);
            prismaMocks.mockTeacherInviteFindFirst.mockImplementation(
                ({ where }: { where: { rosterId?: string; email?: string } }) =>
                    Promise.resolve(
                        where.rosterId
                            ? null
                            : {
                                  id: "legacy-pending",
                                  schoolId: "s1",
                                  rosterId: null,
                                  email: baseInput.email,
                                  expiresAt: new Date(Date.now() + 10_000),
                              },
                    ),
            );

            const res = await createTeacherInvite(baseInput, "roster-1", new Date());

            expect(res.success).toBe(false);
            expect(prismaMocks.mockTeacherInviteCreate).not.toHaveBeenCalled();
        });

        it("succeeds if everything is valid", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { id: "u1", role: "school_admin" },
            } as any);
            vi.mocked(prisma.user.findUnique)
                .mockResolvedValueOnce({ schoolId: "s1" } as any)
                .mockResolvedValueOnce(null as any);
            vi.mocked(prisma.teacherInvite.findFirst).mockResolvedValue(
                null as any,
            );
            vi.mocked(prisma.teacherInvite.create).mockResolvedValue({
                id: "new-invite",
                token: "random-token",
                school: { id: "s1" },
                academicYear: { id: "ay-1" },
            } as any);

            const res = await createTeacherInvite(baseInput);

            expect(res.success).toBe(true);
            expect(res.message).toBe("สร้างคำเชิญสำเร็จ");
            expect(revalidatePath).toHaveBeenCalledWith("/teachers/add");
        });

        it("reissues an expired pending invite by updating the existing row", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { id: "u1", role: "school_admin" },
            } as any);
            vi.mocked(prisma.user.findUnique)
                .mockResolvedValueOnce({ schoolId: "s1" } as any)
                .mockResolvedValueOnce(null as any);
            vi.mocked(prisma.teacherInvite.findFirst).mockResolvedValue({
                id: "expired-invite",
                schoolId: "s1",
                expiresAt: new Date(Date.now() - 10000),
            } as any);
            vi.mocked(prisma.teacherInvite.update).mockResolvedValue({
                id: "expired-invite",
                token: "new-token",
                school: { id: "s1" },
                academicYear: { id: "ay-1" },
            } as any);

            const res = await createTeacherInvite(baseInput);

            expect(res.success).toBe(true);
            expect(prisma.teacherInvite.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: "expired-invite", schoolId: "s1", acceptedAt: null, expiresAt: expect.any(Date) },
                }),
            );
        });

        it("catches errors and returns false", async () => {
            vi.mocked(requireAuth).mockRejectedValue(new Error("DB Down"));
            const res = await createTeacherInvite(baseInput);
            expect(res.success).toBe(false);
            expect(res.message).toBe("เกิดข้อผิดพลาดในการสร้างคำเชิญ");
        });
    });

    describe("acceptTeacherInvite", () => {
        it("rejects an invalid password before hashing", async () => {
            const res = await acceptTeacherInvite("token", "short");

            expect(res.success).toBe(false);
            expect(hashPassword).not.toHaveBeenCalled();
            expect(prismaMocks.mockTeacherInviteUpdateMany).not.toHaveBeenCalled();
        });

        it("rejects an invalid token before hashing", async () => {
            prismaMocks.mockTeacherInviteFindUnique.mockResolvedValue(null);

            const res = await acceptTeacherInvite(
                "invalid-token",
                "StrongPassword123!",
            );

            expect(res.success).toBe(false);
            expect(hashPassword).not.toHaveBeenCalled();
        });

        it("rejects rate-limited requests before hashing", async () => {
            rateLimitMocks.check.mockResolvedValue({
                allowed: false,
                limit: 8,
                remaining: 0,
                resetAt: Date.now() + 60_000,
                retryAfterSeconds: 60,
            });

            const res = await acceptTeacherInvite(
                "token",
                "StrongPassword123!",
            );

            expect(res.success).toBe(false);
            expect(hashPassword).not.toHaveBeenCalled();
            expect(prismaMocks.mockTeacherInviteFindUnique).not.toHaveBeenCalled();
            expect(rateLimitMocks.check).toHaveBeenCalledWith(
                expect.stringMatching(/^request-key:token:[a-f0-9]{32}$/),
            );
        });

        it("fails if invite not found", async () => {
            vi.mocked(hashPassword).mockResolvedValue("hashed");
            vi.mocked(prisma.teacherInvite.updateMany).mockResolvedValue({
                count: 0,
            } as any);
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue(
                null as any,
            );
            const res = await acceptTeacherInvite(
                "token",
                "StrongPassword123!",
            );
            expect(res.success).toBe(false);
            expect(res.message).toBe("ไม่พบคำเชิญ");
        });

        it("fails if already accepted", async () => {
            vi.mocked(hashPassword).mockResolvedValue("hashed");
            vi.mocked(prisma.teacherInvite.updateMany).mockResolvedValue({
                count: 0,
            } as any);
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue({
                acceptedAt: new Date(),
            } as any);
            const res = await acceptTeacherInvite(
                "token",
                "StrongPassword123!",
            );
            expect(res.success).toBe(false);
            expect(res.message).toBe("คำเชิญนี้ถูกใช้งานแล้ว");
        });

        it("fails if expired", async () => {
            vi.mocked(hashPassword).mockResolvedValue("hashed");
            vi.mocked(prisma.teacherInvite.updateMany).mockResolvedValue({
                count: 0,
            } as any);
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue({
                expiresAt: new Date(Date.now() - 10000), // past
            } as any);
            const res = await acceptTeacherInvite(
                "token",
                "StrongPassword123!",
            );
            expect(res.success).toBe(false);
            expect(res.message).toBe("คำเชิญหมดอายุแล้ว");
        });

        it("succeeds for valid invite", async () => {
            vi.mocked(hashPassword).mockResolvedValue("hashed");
            vi.mocked(prisma.teacherInvite.updateMany).mockResolvedValue({
                count: 1,
            } as any);
            vi.mocked(prisma.user.create).mockResolvedValue({
                id: "new-user-id",
            } as any);
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue({
                id: "inv-1",
                email: "x@x.com",
                firstName: "A",
                lastName: "B",
                userRole: "class_teacher",
                schoolId: "s1",
                acceptedAt: null,
                expiresAt: new Date(Date.now() + 10000), // future
            } as any);
            const res = await acceptTeacherInvite(
                "token",
                "StrongPassword123!",
            );
            expect(res.success).toBe(true);
            expect(res.message).toBe("ลงทะเบียนสำเร็จ กรุณาเข้าสู่ระบบ");
        });

        it("catches errors and returns false", async () => {
            vi.mocked(hashPassword).mockResolvedValue("hashed");
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue({
                acceptedAt: null,
                email: baseInput.email,
                schoolId: "s1",
                expiresAt: new Date(Date.now() + 10000),
            } as any);
            vi.mocked(prisma.teacherInvite.updateMany).mockRejectedValue(
                new Error("DB error"),
            );
            const res = await acceptTeacherInvite(
                "tok",
                "StrongPassword123!",
            );
            expect(res.success).toBe(false);
            expect(res.message).toBe("เกิดข้อผิดพลาดในการลงทะเบียน");
        });
    });

    describe("revokeTeacherInvite", () => {
        it("fails if invite not found", async () => {
            vi.mocked(requireAuth).mockResolvedValue({ user: {} } as any);
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue(
                null as any,
            );
            const res = await revokeTeacherInvite("inv-id", new Date());
            expect(res.success).toBe(false);
        });

        it("fails if already accepted", async () => {
            vi.mocked(requireAuth).mockResolvedValue({ user: {} } as any);
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue({
                acceptedAt: new Date(),
            } as any);
            const res = await revokeTeacherInvite("inv-id", new Date());
            expect(res.success).toBe(false);
        });

        it("fails if unauthorized (unrelated school_admin)", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { role: "school_admin", isPrimary: true, schoolId: "s1" },
            } as any);
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue({
                acceptedAt: null,
                schoolId: "s2", // different school
            } as any);
            const res = await revokeTeacherInvite("inv-id", new Date());
            expect(res.success).toBe(false);
            expect(res.message).toBe("ไม่มีสิทธิ์ยกเลิกคำเชิญ");
        });

        it("succeeds and resets only the linked rosterId", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { role: "system_admin" },
            } as any);
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue({
                id: "inv-id",
                acceptedAt: null,
                schoolId: "s1",
                email: "x@x.com",
                rosterId: "roster-id",
            } as any);
            prismaMocks.mockTeacherInviteDelete.mockResolvedValue({ count: 1 });
            const res = await revokeTeacherInvite("inv-id", new Date());

            expect(res.success).toBe(true);
            expect(prismaMocks.mockRosterUpdateMany).toHaveBeenCalledWith({
                where: { id: "roster-id", schoolId: "s1", teacherInvites: expect.objectContaining({ none: expect.any(Object) }) },
                data: { inviteSent: false },
            });
            expect(prismaMocks.mockRosterFindFirst).not.toHaveBeenCalled();
            expect(revalidatePath).toHaveBeenCalledWith("/teachers/add");
        });

        it("catches errors", async () => {
            vi.mocked(requireAuth).mockRejectedValue(new Error("Err"));
            const res = await revokeTeacherInvite("inv-id", new Date());
            expect(res.success).toBe(false);
        });
    });

    describe("getTeacherInvite", () => {
        it("returns fail if not found", async () => {
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue(
                null as any,
            );
            const res = await getTeacherInvite("tok");
            expect(res.success).toBe(false);
            expect(res.message).toBe("ไม่พบคำเชิญ");
        });

        it("returns fail if accepted", async () => {
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue({
                acceptedAt: new Date(),
            } as any);
            const res = await getTeacherInvite("tok");
            expect(res.success).toBe(false);
            expect(res.message).toBe("คำเชิญนี้ถูกใช้งานแล้ว");
        });

        it("returns fail if expired", async () => {
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue({
                acceptedAt: null,
                expiresAt: new Date(Date.now() - 10000),
            } as any);
            const res = await getTeacherInvite("tok");
            expect(res.success).toBe(false);
            expect(res.message).toBe("คำเชิญหมดอายุแล้ว");
        });

        it("succeeds if valid", async () => {
            vi.mocked(prisma.teacherInvite.findUnique).mockResolvedValue({
                acceptedAt: null,
                expiresAt: new Date(Date.now() + 10000),
            } as any);
            const res = await getTeacherInvite("tok");
            expect(res.success).toBe(true);
            expect(res.message).toBe("พบคำเชิญ");
        });

        it("catches error", async () => {
            vi.mocked(prisma.teacherInvite.findUnique).mockRejectedValue(
                new Error("Err"),
            );
            const res = await getTeacherInvite("tok");
            expect(res.success).toBe(false);
        });
    });

    describe("getMyTeacherInvites", () => {
        it("returns forbidden when the role cannot view invites", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { id: "u1", role: "class_teacher", schoolId: "s1" },
            } as never);

            const res = await getMyTeacherInvites();

            expect(res.status).toBe("forbidden");
            expect(prisma.teacherInvite.findMany).not.toHaveBeenCalled();
        });

        it("returns empty array if no schoolId", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { id: "u1", role: "school_admin" },
            } as any);
            vi.mocked(prisma.user.findUnique).mockResolvedValue(null as any);
            const res = await getMyTeacherInvites();
            expect(res).toEqual({ status: "empty", data: [] });
        });

        it("returns invites if schoolId is found in session", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { id: "u1", role: "school_admin", schoolId: "s1" },
            } as any);
            vi.mocked(prisma.teacherInvite.findMany).mockResolvedValue([
                { id: "i1" },
            ] as any);
            const res = await getMyTeacherInvites();
            expect(res.status).toBe("success");
            if (res.status !== "success") {
                throw new Error("Expected invites");
            }
            expect(res.data).toHaveLength(1);
        });

        it("returns transient_error when the invite query rejects", async () => {
            vi.mocked(requireAuth).mockResolvedValue({
                user: { id: "u1", role: "school_admin", schoolId: "s1" },
            } as never);
            vi.mocked(prisma.teacherInvite.findMany).mockRejectedValue(
                new Error("Prisma connection failed"),
            );
            const res = await getMyTeacherInvites();
            expect(res.status).toBe("transient_error");
            if (res.status !== "transient_error") {
                throw new Error("Expected transient_error");
            }
            expect(res.requestId).toEqual(expect.any(String));
            expect(res).not.toHaveProperty("data");
        });
    });
});
