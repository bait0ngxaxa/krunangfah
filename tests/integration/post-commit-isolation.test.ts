import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { STUDENT_IDENTIFIER_REASONS } from "@/lib/constants/student-identifier";
import { createMockUsers, mockSession, setupAuthMocks } from "./helpers/auth-mock";
import {
    createTestAcademicYear,
    createTestActivityProgress,
    createTestPhqResult,
    createTestSchool,
    createTestStudent,
    createTestTeacher,
    createTestUser,
} from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";

const redisInvalidation = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/analytics/redis-cache", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    revalidateRedisAnalyticsCache: redisInvalidation,
}));
setupAuthMocks();

const { revalidatePath, updateTag } = await import("next/cache");
const { confirmActivityComplete } = await import("@/lib/actions/activity/mutations");
const { updateStudentIdentifier, updateStudentProfile, updateStudentStatus } =
    await import("@/lib/actions/student/mutations");
const { createCounselingSession } = await import("@/lib/actions/counseling.actions");
const { createHomeVisit, deleteHomeVisit } = await import("@/lib/actions/home-visit.actions");
const { updateMySchoolInfo } = await import("@/lib/actions/school-info.actions");
const { updateMyTeacherGeneralInfo } = await import("@/lib/actions/teacher-general-info.actions");
const { removeSchoolClass } = await import("@/lib/actions/school-setup.actions");
const { createStudentReferral } = await import("@/lib/actions/referral.actions");
const { saveSystemReferral } = await import("@/lib/actions/system-admin/care-records");
const { updateSystemSchool } = await import("@/lib/actions/system-admin/mutations");

const users = createMockUsers("post-commit");
// Referral input accepts only CUID-shaped IDs.
users.schoolAdmin.id = `cpostcommit${Date.now().toString(36)}`;
const ADVISORY_CLASS = "ม.2/5";
const IDENTIFIER_REASON = STUDENT_IDENTIFIER_REASONS[0];
let schoolId: string;
let studentId: string;
let termId: string;
let phqId: string;
let activityId: string;
let visitId: string;
let emptyClassId: string;

const student = () => prisma.student.findUniqueOrThrow({ where: { id: studentId } });
const activity = () => prisma.activityProgress.findUniqueOrThrow({ where: { id: activityId } });
const visitOf = (id: string) => prisma.homeVisit.findUniqueOrThrow({ where: { id } });
const profile = () => ({
    studentId: "POST-1", firstName: "ชื่อใหม่", lastName: "นามสกุล", gender: null,
    age: null, class: ADVISORY_CLASS, status: "TRANSFERRED",
});
const admin = () => ({ id: users.systemAdmin.id, role: "system_admin" });

interface Workflow {
    name: string;
    actor: keyof typeof users;
    run: () => Promise<{ success?: boolean; status?: string }>;
    /** Asserts the committed rows. */
    verify: () => Promise<void>;
    /** One late invalidation, which only runs if earlier failures were isolated. */
    lastStep: () => string;
}
const workflows: Workflow[] = [
    {
        name: "activity completion", actor: "classTeacher",
        run: () => confirmActivityComplete(activityId),
        verify: async () => expect((await activity()).status).toBe("pending_assessment"),
        lastStep: () => `analytics:school:${schoolId}`,
    },
    {
        name: "student status", actor: "schoolAdmin",
        run: () => updateStudentStatus(studentId, "TRANSFERRED"),
        verify: async () => expect((await student()).status).toBe("TRANSFERRED"),
        lastStep: () => `analytics:school:${schoolId}`,
    },
    {
        name: "student profile", actor: "schoolAdmin",
        run: () => updateStudentProfile(studentId, profile(), { activePhqResultId: phqId }),
        verify: async () => expect(await student()).toMatchObject({ firstName: "ชื่อใหม่", status: "TRANSFERRED" }),
        lastStep: () => `analytics:school:${schoolId}`,
    },
    {
        name: "student identifier", actor: "schoolAdmin",
        run: async () => updateStudentIdentifier(studentId, {
            nationalId: "G123456789012", expectedUpdatedAt: (await student()).updatedAt.toISOString(),
            reason: IDENTIFIER_REASON,
        }, { activePhqResultId: phqId }),
        verify: async () => {
            expect((await student()).nationalId).toBe("G123456789012");
            expect(await prisma.studentIdentifierAuditEvent.count({ where: { studentId } })).toBe(1);
        },
        lastStep: () => `/students/${studentId}`,
    },
    {
        name: "counseling creation", actor: "classTeacher",
        run: () => createCounselingSession({
            studentId, academicYearId: termId, idempotencyKey: randomUUID(),
            sessionDate: new Date("2024-06-01"), counselorName: "ครูทดสอบ", summary: "บันทึกทดสอบ",
        }),
        verify: async () => expect(await prisma.counselingSession.count({ where: { studentId } })).toBe(1),
        lastStep: () => `/students/${studentId}`,
    },
    {
        name: "home visit creation", actor: "classTeacher",
        run: () => createHomeVisit({
            studentId, academicYearId: termId, idempotencyKey: randomUUID(),
            visitDate: new Date("2024-06-02"), description: "บันทึกทดสอบ",
        }),
        verify: async () => expect(await prisma.homeVisit.count({ where: { studentId } })).toBe(2),
        lastStep: () => `/students/${studentId}`,
    },
    {
        name: "home visit deletion", actor: "classTeacher",
        run: () => deleteHomeVisit(visitId),
        verify: async () => expect((await visitOf(visitId)).deletedAt).not.toBeNull(),
        lastStep: () => `/students/${studentId}`,
    },
    {
        name: "school information", actor: "schoolAdmin",
        run: () => updateMySchoolInfo({ name: "โรงเรียนชื่อใหม่", province: "" }),
        verify: async () => expect(await prisma.school.findUnique({ where: { id: schoolId } }))
            .toMatchObject({ name: "โรงเรียนชื่อใหม่", province: null }),
        lastStep: () => "/settings",
    },
    {
        name: "teacher information", actor: "classTeacher",
        run: () => updateMyTeacherGeneralInfo({
            firstName: "ครูใหม่", lastName: "ทดสอบ", age: 31, schoolRole: "ครูประจำชั้น", projectRole: "care",
        }),
        verify: async () => expect(await prisma.teacher.findUnique({ where: { userId: users.classTeacher.id } }))
            .toMatchObject({ firstName: "ครูใหม่", age: 31 }),
        lastStep: () => "/settings",
    },
    {
        name: "class removal", actor: "schoolAdmin",
        run: () => removeSchoolClass(emptyClassId),
        verify: async () => expect(await prisma.schoolClass.count({ where: { id: emptyClassId } })).toBe(0),
        lastStep: () => `analytics:school:${schoolId}`,
    },
    {
        name: "student referral", actor: "classTeacher",
        run: () => createStudentReferral({ studentId, toTeacherUserId: users.schoolAdmin.id }),
        verify: async () => expect((await student()).activeReferralId).not.toBeNull(),
        lastStep: () => `/students/${studentId}`,
    },
    {
        name: "system admin referral", actor: "systemAdmin",
        run: () => saveSystemReferral({
            studentId, toTeacherUserId: users.schoolAdmin.id, reason: "ทดสอบหลัง commit",
        }, admin()),
        verify: async () => {
            const { activeReferralId } = await student();
            expect(await prisma.systemAdminEvent.count({ where: { targetId: activeReferralId ?? "" } })).toBe(1);
        },
        lastStep: () => `analytics:school:${schoolId}`,
    },
    {
        name: "system admin school edit", actor: "systemAdmin",
        run: async () => updateSystemSchool({
            id: schoolId, name: "ชื่อจากผู้ดูแล", province: "", reason: "ทดสอบหลัง commit",
            expectedUpdatedAt: (await prisma.school.findUniqueOrThrow({ where: { id: schoolId } })).updatedAt,
        }, admin()),
        verify: async () => {
            expect((await prisma.school.findUniqueOrThrow({ where: { id: schoolId } })).name).toBe("ชื่อจากผู้ดูแล");
            expect(await prisma.systemAdminEvent.count({ where: { targetId: schoolId } })).toBe(1);
        },
        lastStep: () => "/admin/data-management",
    },
];

beforeEach(async () => {
    schoolId = (await createTestSchool()).id;
    for (const user of Object.values(users)) if (user.role !== "system_admin") user.schoolId = schoolId;
    await createTestUser(users.systemAdmin);
    await createTestUser(users.schoolAdmin, schoolId);
    await createTestUser(users.classTeacher, schoolId);
    await createTestTeacher(users.classTeacher.id, { advisoryClass: ADVISORY_CLASS });
    await createTestTeacher(users.schoolAdmin.id, { advisoryClass: "ม.3/1" });
    termId = (await createTestAcademicYear({ year: 2841 })).id;
    // Status changes adjust the class count of the current term.
    await prisma.academicYear.update({ where: { id: termId }, data: { isCurrent: true } });
    await prisma.schoolClass.create({
        data: {
            schoolId, name: ADVISORY_CLASS, expectedStudentCount: 30,
            terms: { create: { academicYearId: termId, expectedStudentCount: 30 } },
        },
    });
    emptyClassId = (await prisma.schoolClass.create({
        data: { schoolId, name: "ม.6/9", expectedStudentCount: 30 },
    })).id;
    studentId = (await createTestStudent(schoolId, { studentId: "POST-1", class: ADVISORY_CLASS })).id;
    phqId = (await createTestPhqResult(studentId, termId, users.schoolAdmin.id)).id;
    activityId = (await createTestActivityProgress(studentId, phqId, 1, { status: "in_progress" })).id;
    await prisma.worksheetUpload.createMany({
        data: [1, 2].map((worksheetNumber) => ({
            activityProgressId: activityId, worksheetNumber, fileName: "synthetic.png",
            fileUrl: `/api/uploads/worksheets/${activityId}-${worksheetNumber}.png`,
            fileType: "image/png", fileSize: 1,
        })),
    });
    visitId = (await prisma.homeVisit.create({
        data: {
            studentId, academicYearId: termId, visitNumber: 1, visitDate: new Date("2024-06-01"),
            description: "ข้อมูลทดสอบ", teacherName: "ครูทดสอบ", teacherRole: "ครูประจำชั้น",
            createdById: users.classTeacher.id,
        },
    })).id;
    redisInvalidation.mockResolvedValue(undefined);
});

afterEach(async () => {
    vi.restoreAllMocks();
    vi.mocked(revalidatePath).mockReset();
    vi.mocked(updateTag).mockReset();
    redisInvalidation.mockReset();
    const referrals = await prisma.studentReferral.findMany({ where: { studentId }, select: { id: true } });
    await prisma.systemAdminEvent.deleteMany({
        where: { targetId: { in: [schoolId, ...referrals.map(({ id }) => id)] } },
    });
    await prisma.student.updateMany({ where: { id: studentId }, data: { activeReferralId: null } });
    await prisma.studentReferral.deleteMany({ where: { studentId } });
    await prisma.studentIdentifierAuditEvent.deleteMany({ where: { studentId } });
    await prisma.counselingSession.deleteMany({ where: { studentId } });
    await prisma.homeVisit.deleteMany({ where: { studentId } });
    await prisma.schoolClass.deleteMany({ where: { schoolId } });
    await cleanupAll();
});

const succeeded = (result: { success?: boolean; status?: string }): boolean =>
    result.success === true || result.status === "success";

describe.each(workflows)("$name", ({ actor, run, verify, lastStep }) => {
    it("stays successful, commits once and attempts every step when caches fail", async () => {
        mockSession(users[actor]);
        const attempted: string[] = [];
        redisInvalidation.mockRejectedValue(new Error("Synthetic Redis rejection"));
        for (const invalidate of [revalidatePath, updateTag]) {
            vi.mocked(invalidate).mockImplementation((target: string) => {
                attempted.push(target);
                throw new Error("Synthetic cache outage");
            });
        }
        expect(succeeded(await run())).toBe(true);
        await verify();
        expect(attempted).toContain(lastStep());
    });

    it("still fails, and invalidates nothing, when the database fails", async () => {
        mockSession(users[actor]);
        const failure = new Error("Synthetic database failure");
        let reached = false;
        const transaction = prisma.$transaction.bind(prisma);
        vi.spyOn(prisma, "$transaction").mockImplementation((async (
            callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object,
        ) => transaction(async (tx) => {
            await callback(tx);
            reached = true;
            throw failure;
        }, options)) as never);
        vi.spyOn(prisma.school, "update").mockImplementation((() => {
            reached = true;
            return Promise.reject(failure);
        }) as never);
        // Some actions report the failure, others let it reach their entry point.
        const result = await run().catch(() => ({ success: false }));
        expect(reached).toBe(true);
        expect(succeeded(result)).toBe(false);
        expect(revalidatePath).not.toHaveBeenCalled();
        expect(updateTag).not.toHaveBeenCalled();
    });
});

describe("required writes are not best-effort", () => {
    it("rolls back an identifier change when its audit event cannot be stored", async () => {
        mockSession(users.schoolAdmin);
        const before = await student();
        const transaction = prisma.$transaction.bind(prisma);
        vi.spyOn(prisma, "$transaction").mockImplementation((async (
            callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object,
        ) => transaction(async (tx) => {
            vi.spyOn(tx.studentIdentifierAuditEvent, "create").mockImplementation(() => {
                throw new Error("Synthetic audit failure");
            });
            return callback(tx);
        }, options)) as never);
        expect((await updateStudentIdentifier(studentId, {
            nationalId: "G123456789012", expectedUpdatedAt: before.updatedAt.toISOString(),
            reason: IDENTIFIER_REASON,
        }, { activePhqResultId: phqId })).success).toBe(false);
        expect(await student()).toEqual(before);
    });

    it("keeps a home visit when its photo cleanup cannot be queued", async () => {
        mockSession(users.classTeacher);
        await prisma.homeVisitPhoto.create({
            data: {
                homeVisitId: visitId, slot: 1, fileName: "synthetic.png", fileType: "image/png", fileSize: 1,
                fileUrl: `/api/uploads/home-visits/${visitId}.png`,
            },
        });
        const transaction = prisma.$transaction.bind(prisma);
        vi.spyOn(prisma, "$transaction").mockImplementation((async (
            callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object,
        ) => transaction(async (tx) => {
            vi.spyOn(tx.fileDeletionOutbox, "createMany").mockImplementation(() => {
                throw new Error("Synthetic outbox failure");
            });
            return callback(tx);
        }, options)) as never);
        expect((await deleteHomeVisit(visitId)).success).toBe(false);
        expect((await visitOf(visitId)).deletedAt).toBeNull();
    });

    it("still refuses an unauthorized change", async () => {
        mockSession(users.classTeacher);
        await prisma.teacher.update({
            where: { userId: users.classTeacher.id }, data: { advisoryClass: "ม.1/1" },
        });
        expect((await updateStudentStatus(studentId, "TRANSFERRED")).success).toBe(false);
        expect((await confirmActivityComplete(activityId)).success).toBe(false);
        expect((await student()).status).toBe("ACTIVE");
        expect(revalidatePath).not.toHaveBeenCalled();
    });
});
