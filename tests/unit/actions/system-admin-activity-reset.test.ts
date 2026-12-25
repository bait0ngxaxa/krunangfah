import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => {
    const tx = {
        worksheetUpload: { deleteMany: vi.fn(), findMany: vi.fn() },
        activityProgress: { updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
        phqResult: { findFirst: vi.fn() },
        systemAdminEvent: { create: vi.fn() },
        fileDeletionOutbox: { createMany: vi.fn() },
    };
    return {
        activityProgressFindUnique: vi.fn(),
        phqResultFindFirst: vi.fn(),
        transaction: vi.fn(),
        tx,
    };
});

const logMocks = vi.hoisted(() => ({
    logError: vi.fn(),
}));

vi.mock("@/lib/database/prisma", () => ({
    prisma: {
        activityProgress: { findUnique: prismaMocks.activityProgressFindUnique },
        phqResult: { findFirst: prismaMocks.phqResultFindFirst },
        $transaction: prismaMocks.transaction,
    },
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
    updateTag: vi.fn(),
}));

vi.mock("@/lib/actions/analytics/cache", () => ({
    revalidateAnalyticsCache: vi.fn(),
}));

vi.mock("@/lib/actions/student/cache", () => ({
    revalidateStudentsCache: vi.fn(),
}));

vi.mock("@/lib/utils/logging", () => ({
    logError: logMocks.logError,
}));

import { revalidatePath } from "next/cache";
import { revalidateAnalyticsCache } from "@/lib/actions/analytics/cache";
import { resetSystemActivityProgress } from "@/lib/actions/system-admin/care-records-activity-reset";

const activityId = "cmactivity000000000000001";
const studentId = "cmstudent0000000000000001";
const phqResultId = "cmphq000000000000000001";
const expectedUpdatedAt = new Date("2026-07-07T00:00:00.000Z");

describe("resetSystemActivityProgress", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        prismaMocks.transaction.mockImplementation(
            async (callback: (tx: typeof prismaMocks.tx) => Promise<unknown>) =>
                callback(prismaMocks.tx),
        );
        prismaMocks.activityProgressFindUnique.mockResolvedValue(
            createActivityRow("completed"),
        );
        prismaMocks.phqResultFindFirst.mockResolvedValue({ id: phqResultId });
        prismaMocks.tx.phqResult.findFirst.mockResolvedValue({ id: phqResultId });
        prismaMocks.tx.worksheetUpload.findMany.mockResolvedValue([
            { fileUrl: "/api/uploads/worksheets/activity-2.png", idempotencyKey: null },
            { fileUrl: "/api/uploads/worksheets/activity-3.png", idempotencyKey: null },
        ]);
        prismaMocks.tx.activityProgress.updateMany.mockResolvedValue({ count: 1 });
        prismaMocks.tx.activityProgress.findUniqueOrThrow.mockResolvedValue(
            createActivityRow("in_progress"),
        );
    });

    it("clears selected and later activity data, then returns selected activity to in_progress", async () => {
        const result = await resetSystemActivityProgress(
            { id: activityId, expectedUpdatedAt, reason: "ครูบันทึกกิจกรรมเกิน" },
            {
                id: "cmadmin00000000000000001",
                email: "admin@example.com",
                name: "System Admin",
                role: "system_admin",
            },
        );

        expect(result.success).toBe(true);
        expect(prismaMocks.tx.worksheetUpload.findMany).toHaveBeenCalledWith({
            where: {
                activityProgress: {
                    studentId,
                    phqResultId,
                    activityNumber: { gte: 2 },
                },
            },
            select: { fileUrl: true, idempotencyKey: true },
        });
        expect(prismaMocks.tx.worksheetUpload.deleteMany).toHaveBeenCalledWith({
            where: {
                activityProgress: {
                    studentId,
                    phqResultId,
                    activityNumber: { gte: 2 },
                },
            },
        });
        expect(prismaMocks.tx.activityProgress.updateMany).toHaveBeenCalledWith({
            where: {
                studentId,
                phqResultId,
                activityNumber: { gt: 2 },
            },
            data: expect.objectContaining({ status: "locked" }),
        });
        expect(prismaMocks.tx.activityProgress.updateMany).toHaveBeenCalledWith({
            where: { id: activityId, updatedAt: expectedUpdatedAt },
            data: expect.objectContaining({
                status: "in_progress",
                scheduledDate: null,
                completedAt: null,
                teacherId: null,
                internalProblems: null,
                externalProblems: null,
                problemType: null,
            }),
        });
        expect(prismaMocks.tx.fileDeletionOutbox.createMany).toHaveBeenCalledWith({
            data: [
                { fileUrl: "/api/uploads/worksheets/activity-2.png" },
                { fileUrl: "/api/uploads/worksheets/activity-3.png" },
            ],
            skipDuplicates: true,
        });
        expect(prismaMocks.tx.systemAdminEvent.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                action: "RESET",
                targetType: "activityProgress",
                targetId: activityId,
                reason: "ครูบันทึกกิจกรรมเกิน",
            }),
        });
    });

    it("rejects resetting an activity from an older PHQ result", async () => {
        prismaMocks.phqResultFindFirst.mockResolvedValue({ id: "newer-phq" });

        const result = await resetSystemActivityProgress(
            { id: activityId, expectedUpdatedAt, reason: "ไม่ควรแก้ย้อนหลัง" },
            {
                id: "cmadmin00000000000000001",
                email: "admin@example.com",
                name: "System Admin",
                role: "system_admin",
            },
        );

        expect(result).toEqual({
            success: false,
            message: "แก้ไขข้อมูลได้เฉพาะผลคัดกรองล่าสุดของนักเรียน",
        });
        expect(prismaMocks.transaction).not.toHaveBeenCalled();
    });

    it("rejects resetting a legacy round 2 activity server-side", async () => {
        prismaMocks.activityProgressFindUnique.mockResolvedValue(
            createActivityRow("completed", 2),
        );

        const result = await resetSystemActivityProgress(
            {
                id: activityId,
                expectedUpdatedAt,
                reason: "ไม่ควรรีเซ็ตกิจกรรมรอบ 2",
            },
            {
                id: "cmadmin00000000000000001",
                email: "admin@example.com",
                name: "System Admin",
                role: "system_admin",
            },
        );

        expect(result).toEqual({
            success: false,
            message: "กิจกรรมช่วยเหลือมีได้เฉพาะผลคัดกรองครั้งที่ 1",
        });
        expect(prismaMocks.transaction).not.toHaveBeenCalled();
        expect(prismaMocks.tx.worksheetUpload.deleteMany).not.toHaveBeenCalled();
        expect(prismaMocks.tx.activityProgress.updateMany).not.toHaveBeenCalled();
    });

    it("does not reset an activity when its PHQ becomes historical before the transaction", async () => {
        prismaMocks.tx.phqResult.findFirst.mockResolvedValue({
            id: "newer-phq",
        });

        const result = await resetSystemActivityProgress(
            { id: activityId, expectedUpdatedAt, reason: "ไม่ควรแก้ย้อนหลัง" },
            {
                id: "cmadmin00000000000000001",
                email: "admin@example.com",
                name: "System Admin",
                role: "system_admin",
            },
        );

        expect(result).toEqual({
            success: false,
            message: "แก้ไขข้อมูลได้เฉพาะผลคัดกรองล่าสุดของนักเรียน",
        });
        expect(prismaMocks.tx.activityProgress.updateMany).not.toHaveBeenCalled();
        expect(prismaMocks.tx.worksheetUpload.deleteMany).not.toHaveBeenCalled();
        expect(prismaMocks.tx.systemAdminEvent.create).not.toHaveBeenCalled();
    });

    it("keeps the committed reset successful when cache invalidation fails", async () => {
        vi.mocked(revalidateAnalyticsCache).mockRejectedValue(new Error("cache down"));
        vi.mocked(revalidatePath).mockImplementation(() => {
            throw new Error("cache down");
        });

        const result = await resetSystemActivityProgress(
            { id: activityId, expectedUpdatedAt, reason: "ทดสอบไฟล์ค้าง" },
            {
                id: "cmadmin00000000000000001",
                email: "admin@example.com",
                name: "System Admin",
                role: "system_admin",
            },
        );

        expect(result.success).toBe(true);
        // Every invalidation is attempted even though earlier ones failed.
        expect(revalidatePath).toHaveBeenCalledTimes(2);
        expect(revalidateAnalyticsCache).toHaveBeenCalledOnce();
        expect(logMocks.logError).toHaveBeenCalledTimes(3);
    });

    it.each(["locked", "in_progress"] as const)(
        "rejects rollback when activity status is %s",
        async (status) => {
            prismaMocks.activityProgressFindUnique.mockResolvedValue(
                createActivityRow(status),
            );

            const result = await resetSystemActivityProgress(
                { id: activityId, expectedUpdatedAt, reason: "ไม่ควรถอยกิจกรรมที่ยังไม่เสร็จ" },
                {
                    id: "cmadmin00000000000000001",
                    email: "admin@example.com",
                    name: "System Admin",
                    role: "system_admin",
                },
            );

            expect(result).toEqual({
                success: false,
                message: "ล้างผลกิจกรรมได้เฉพาะกิจกรรมที่เสร็จแล้ว",
            });
            expect(prismaMocks.transaction).not.toHaveBeenCalled();
            expect(prismaMocks.tx.fileDeletionOutbox.createMany).not.toHaveBeenCalled();
        },
    );

    it("fails the reset when the audit event cannot be written", async () => {
        prismaMocks.tx.systemAdminEvent.create.mockRejectedValue(
            new Error("audit failed"),
        );

        await expect(
            resetSystemActivityProgress(
                { id: activityId, expectedUpdatedAt, reason: "ทดสอบ rollback เมื่อ audit ล้ม" },
                {
                    id: "cmadmin00000000000000001",
                    email: "admin@example.com",
                    name: "System Admin",
                    role: "system_admin",
                },
            ),
        ).rejects.toThrow("audit failed");

    });

    it("rejects a stale reset without clearing newer activity data or writing an audit event", async () => {
        prismaMocks.tx.activityProgress.updateMany.mockResolvedValue({ count: 0 });

        const result = await resetSystemActivityProgress(
            {
                id: activityId,
                expectedUpdatedAt: new Date("2026-07-07T00:00:00.000Z"),
                reason: "ข้อมูลบนหน้าจอล้าสมัย",
            },
            {
                id: "cmadmin00000000000000001",
                email: "admin@example.com",
                name: "System Admin",
                role: "system_admin",
            },
        );

        expect(result).toEqual({
            success: false,
            message: "ข้อมูลถูกแก้ไขแล้ว กรุณาโหลดข้อมูลล่าสุดและลองใหม่",
        });
        expect(prismaMocks.tx.worksheetUpload.deleteMany).not.toHaveBeenCalled();
        expect(prismaMocks.tx.systemAdminEvent.create).not.toHaveBeenCalled();
        expect(prismaMocks.tx.fileDeletionOutbox.createMany).not.toHaveBeenCalled();
    });
});

function createActivityRow(
    status: "locked" | "completed" | "in_progress",
    assessmentRound = 1,
) {
    return {
        id: activityId,
        studentId,
        phqResultId,
        activityNumber: 2,
        status,
        unlockedAt: new Date("2026-07-07T00:00:00.000Z"),
        scheduledDate: status === "completed"
            ? new Date("2026-07-08T00:00:00.000Z")
            : null,
        completedAt: status === "completed"
            ? new Date("2026-07-07T00:00:00.000Z")
            : null,
        teacherId: "cmteacher0000000000000001",
        teacherNotes: status === "completed" ? "บันทึกเดิม" : null,
        internalProblems: status === "completed" ? "กังวล" : null,
        externalProblems: null,
        problemType: status === "completed" ? "internal" : null,
        updatedAt: expectedUpdatedAt,
        student: { schoolId: "cmschool0000000000000001" },
        teacher: null,
        phqResult: {
            assessmentRound,
            academicYear: { year: 2569, semester: 1 },
        },
    };
}
