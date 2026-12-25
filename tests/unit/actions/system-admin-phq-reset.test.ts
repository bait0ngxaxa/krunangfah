import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => {
    const tx = {
        worksheetUpload: { deleteMany: vi.fn(), findMany: vi.fn() },
        activityProgress: { deleteMany: vi.fn() },
        phqResult: {
            deleteMany: vi.fn(),
            findFirst: vi.fn(),
            updateMany: vi.fn(),
        },
        systemAdminEvent: { create: vi.fn() },
        fileDeletionOutbox: { createMany: vi.fn() },
    };
    return {
        phqResultFindUnique: vi.fn(),
        phqResultFindMany: vi.fn(),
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
        phqResult: {
            findUnique: prismaMocks.phqResultFindUnique,
            findMany: prismaMocks.phqResultFindMany,
            findFirst: prismaMocks.phqResultFindFirst,
        },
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
import { resetSystemPhqResult } from "@/lib/actions/system-admin/care-records-phq-reset";

const studentId = "cmstudent0000000000000001";
const academicYearId = "cmacademic0000000000001";
const nextAcademicYearId = "cmacademic0000000000002";
const phqRound1Id = "cmphq000000000000000001";
const phqRound2Id = "cmphq000000000000000002";
const phqNextTermId = "cmphq000000000000000003";

describe("resetSystemPhqResult", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        prismaMocks.transaction.mockImplementation(
            async (callback: (tx: typeof prismaMocks.tx) => Promise<unknown>) =>
                callback(prismaMocks.tx),
        );
        prismaMocks.phqResultFindUnique.mockResolvedValue(createPhqRow(phqRound1Id, 1));
        prismaMocks.phqResultFindFirst.mockResolvedValue(createPhqRow(phqRound1Id, 1));
        prismaMocks.tx.phqResult.findFirst.mockResolvedValue(
            createPhqRow(phqRound1Id, 1),
        );
        prismaMocks.tx.worksheetUpload.findMany.mockResolvedValue([
            { fileUrl: "/api/uploads/worksheets/phq-round-1.png", idempotencyKey: null },
        ]);
        prismaMocks.tx.phqResult.updateMany.mockResolvedValue({ count: 1 });
    });

    it("rejects resetting Round 1 while same-term Round 2 is canonical latest", async () => {
        prismaMocks.tx.phqResult.findFirst.mockResolvedValue(
            createPhqRow(phqRound2Id, 2),
        );

        const result = await resetSystemPhqResult(
            { id: phqRound1Id, expectedUpdatedAt, reason: "ครูนำเข้าคะแนน PHQ ผิดรอบ" },
            {
                id: "cmadmin00000000000000001",
                email: "admin@example.com",
                name: "System Admin",
                role: "system_admin",
            },
        );

        expect(result).toEqual({
            success: false,
            message: "ล้างผล PHQ ได้เฉพาะผลคัดกรองล่าสุดของนักเรียน",
        });
        expect(prismaMocks.tx.phqResult.updateMany).not.toHaveBeenCalled();
        expect(prismaMocks.tx.worksheetUpload.findMany).not.toHaveBeenCalled();
        expect(prismaMocks.tx.worksheetUpload.deleteMany).not.toHaveBeenCalled();
        expect(prismaMocks.tx.activityProgress.deleteMany).not.toHaveBeenCalled();
        expect(prismaMocks.tx.phqResult.deleteMany).not.toHaveBeenCalled();
        expect(prismaMocks.tx.systemAdminEvent.create).not.toHaveBeenCalled();
        expect(prismaMocks.tx.fileDeletionOutbox.createMany).not.toHaveBeenCalled();
        expect(prismaMocks.phqResultFindMany).not.toHaveBeenCalled();
    });

    it("resets Round 2 when it is canonical latest", async () => {
        prismaMocks.phqResultFindUnique.mockResolvedValue(createPhqRow(phqRound2Id, 2));
        prismaMocks.tx.phqResult.findFirst.mockResolvedValue(
            createPhqRow(phqRound2Id, 2),
        );

        const result = await resetSystemPhqResult(
            { id: phqRound2Id, expectedUpdatedAt, reason: "แก้ไขผลคัดกรองครั้งที่ 2" },
            {
                id: "cmadmin00000000000000001",
                email: "admin@example.com",
                name: "System Admin",
                role: "system_admin",
            },
        );

        expect(result.success).toBe(true);
        expect(result.updated?.deletedPhqIds).toEqual([phqRound2Id]);
        expect(prismaMocks.tx.worksheetUpload.deleteMany).toHaveBeenCalledWith({
            where: {
                activityProgress: {
                    phqResultId: { in: [phqRound2Id] },
                },
            },
        });
        expect(prismaMocks.tx.worksheetUpload.findMany).toHaveBeenCalledWith({
            where: {
                activityProgress: {
                    phqResultId: { in: [phqRound2Id] },
                },
            },
            select: { fileUrl: true, idempotencyKey: true },
        });
        expect(prismaMocks.tx.activityProgress.deleteMany).toHaveBeenCalledWith({
            where: { phqResultId: { in: [phqRound2Id] } },
        });
        expect(prismaMocks.tx.phqResult.deleteMany).toHaveBeenCalledWith({
            where: { id: { in: [phqRound2Id] } },
        });
        expect(prismaMocks.tx.fileDeletionOutbox.createMany).toHaveBeenCalledWith({
            data: [
                { fileUrl: "/api/uploads/worksheets/phq-round-1.png" },
            ],
            skipDuplicates: true,
        });
        expect(prismaMocks.tx.systemAdminEvent.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                action: "RESET",
                targetType: "phqResult",
                targetId: phqRound2Id,
                reason: "แก้ไขผลคัดกรองครั้งที่ 2",
            }),
        });
    });

    it("resets Round 1 after Round 2 has been removed", async () => {
        const result = await resetSystemPhqResult(
            { id: phqRound1Id, expectedUpdatedAt, reason: "เริ่มทำผลคัดกรองครั้งที่ 1 ใหม่" },
            {
                id: "cmadmin00000000000000001",
                email: "admin@example.com",
                name: "System Admin",
                role: "system_admin",
            },
        );

        expect(result.success).toBe(true);
        expect(result.updated?.deletedPhqIds).toEqual([phqRound1Id]);
        expect(prismaMocks.tx.phqResult.deleteMany).toHaveBeenCalledWith({
            where: { id: { in: [phqRound1Id] } },
        });
    });

    it("keeps the committed reset successful when cache invalidation fails", async () => {
        vi.mocked(revalidateAnalyticsCache).mockRejectedValue(new Error("cache down"));
        vi.mocked(revalidatePath).mockImplementation(() => {
            throw new Error("cache down");
        });

        const result = await resetSystemPhqResult(
            { id: phqRound1Id, expectedUpdatedAt, reason: "ทดสอบไฟล์ค้าง" },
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

    it("rejects rollback for an old term when a newer PHQ term exists", async () => {
        prismaMocks.phqResultFindUnique.mockResolvedValue(
            createPhqRow(phqRound1Id, 1, { year: 2569, semester: 1 }),
        );
        prismaMocks.tx.phqResult.findFirst.mockResolvedValue(
            createPhqRow(phqNextTermId, 1, {
                academicYearId: nextAcademicYearId,
                year: 2569,
                semester: 2,
            }),
        );

        const result = await resetSystemPhqResult(
            { id: phqRound1Id, expectedUpdatedAt, reason: "ไม่ควรล้างผลย้อนหลังข้ามเทอม" },
            {
                id: "cmadmin00000000000000001",
                email: "admin@example.com",
                name: "System Admin",
                role: "system_admin",
            },
        );

        expect(result).toEqual({
            success: false,
            message: "ล้างผล PHQ ได้เฉพาะผลคัดกรองล่าสุดของนักเรียน",
        });
        expect(prismaMocks.phqResultFindMany).not.toHaveBeenCalled();
        expect(prismaMocks.transaction).toHaveBeenCalledOnce();
        expect(prismaMocks.tx.fileDeletionOutbox.createMany).not.toHaveBeenCalled();
    });

    it("rejects reset when a newer PHQ term appears before the transaction", async () => {
        prismaMocks.tx.phqResult.findFirst.mockResolvedValue(
            createPhqRow(phqNextTermId, 1, {
                academicYearId: nextAcademicYearId,
                year: 2569,
                semester: 2,
            }),
        );

        const result = await resetSystemPhqResult(
            { id: phqRound1Id, expectedUpdatedAt, reason: "ไม่ควรล้างผลเดิมหลังมีเทอมใหม่" },
            {
                id: "cmadmin00000000000000001",
                email: "admin@example.com",
                name: "System Admin",
                role: "system_admin",
            },
        );

        expect(result).toEqual({
            success: false,
            message: "ล้างผล PHQ ได้เฉพาะผลคัดกรองล่าสุดของนักเรียน",
        });
        expect(prismaMocks.tx.phqResult.updateMany).not.toHaveBeenCalled();
        expect(prismaMocks.transaction).toHaveBeenCalledWith(
            expect.any(Function),
            expect.objectContaining({ isolationLevel: "Serializable" }),
        );
    });

    it("returns a stale response without destructive side effects", async () => {
        prismaMocks.tx.phqResult.updateMany.mockResolvedValue({ count: 0 });

        const result = await resetSystemPhqResult(
            { id: phqRound1Id, expectedUpdatedAt, reason: "ข้อมูลเก่ากว่ารายการปัจจุบัน" },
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
        expect(prismaMocks.tx.worksheetUpload.findMany).not.toHaveBeenCalled();
        expect(prismaMocks.tx.activityProgress.deleteMany).not.toHaveBeenCalled();
        expect(prismaMocks.tx.phqResult.deleteMany).not.toHaveBeenCalled();
        expect(prismaMocks.tx.systemAdminEvent.create).not.toHaveBeenCalled();
        expect(prismaMocks.tx.fileDeletionOutbox.createMany).not.toHaveBeenCalled();
    });

    it("fails the reset when the audit event cannot be written", async () => {
        prismaMocks.tx.systemAdminEvent.create.mockRejectedValue(
            new Error("audit failed"),
        );

        await expect(
            resetSystemPhqResult(
                { id: phqRound1Id, expectedUpdatedAt, reason: "ทดสอบ rollback เมื่อ audit ล้ม" },
                {
                    id: "cmadmin00000000000000001",
                    email: "admin@example.com",
                    name: "System Admin",
                    role: "system_admin",
                },
            ),
        ).rejects.toThrow("audit failed");

        expect(prismaMocks.tx.phqResult.deleteMany).not.toHaveBeenCalled();
    });
});

function createPhqRow(
    id: string,
    assessmentRound: number,
    overrides: {
        academicYearId?: string;
        year?: number;
        semester?: number;
    } = {},
) {
    return {
        id,
        studentId,
        academicYearId: overrides.academicYearId ?? academicYearId,
        assessmentRound,
        q1: 1,
        q2: 1,
        q3: 1,
        q4: 1,
        q5: 1,
        q6: 1,
        q7: 1,
        q8: 1,
        q9: 1,
        q9a: false,
        q9b: false,
        totalScore: 9,
        riskLevel: "GREEN",
        referredToHospital: false,
        hospitalName: null,
        createdAt: new Date("2026-07-07T00:00:00.000Z"),
        updatedAt: expectedUpdatedAt,
        academicYear: {
            year: overrides.year ?? 2569,
            semester: overrides.semester ?? 1,
        },
        student: { schoolId: "cmschool0000000000000001" },
    };
}

const expectedUpdatedAt = new Date("2026-07-07T00:00:00.000Z");
