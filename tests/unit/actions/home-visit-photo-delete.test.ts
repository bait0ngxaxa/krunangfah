import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    auth: vi.fn(),
    findUnique: vi.fn(),
    homeVisitFindFirst: vi.fn(),
    userFindUnique: vi.fn(),
    revalidatePath: vi.fn(),
    transaction: vi.fn(),
    transactionDelete: vi.fn(),
    enqueueCleanup: vi.fn(),
    verifyStudentAccessForUser: vi.fn(),
    unlink: vi.fn(),
    logError: vi.fn(),
}));

vi.mock("@/lib/auth/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/database/prisma", () => ({
    prisma: {
        $transaction: mocks.transaction,
    },
}));
vi.mock("fs/promises", () => ({
    mkdir: vi.fn(),
    unlink: mocks.unlink,
    writeFile: vi.fn(),
}));
vi.mock("@/lib/security/student-access", () => ({
    verifyStudentAccessForUser: mocks.verifyStudentAccessForUser,
}));
vi.mock("@/lib/actions/care-record-current-policy", () => ({
    canMutateAcademicYearContext: vi.fn(async () => true),
    LATEST_CARE_RECORD_ONLY_MESSAGE:
        "แก้ไขข้อมูลได้เฉพาะผลคัดกรองล่าสุดของนักเรียน",
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/utils/logging", () => ({ logError: mocks.logError }));

const { deleteHomeVisitPhoto } = await import(
    "@/lib/actions/home-visit-photo.actions"
);

describe("deleteHomeVisitPhoto", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.auth.mockResolvedValue({
            user: { id: "teacher-1", role: "class_teacher" },
        });
        mocks.findUnique.mockResolvedValue({
            homeVisitId: "visit-1",
            fileUrl: "/api/uploads/home-visits/photo.png",
            idempotencyKey: null,
        });
        mocks.homeVisitFindFirst.mockResolvedValue({
            studentId: "student-1",
            academicYearId: "term-1",
        });
        mocks.userFindUnique.mockResolvedValue({
            role: "class_teacher",
            deletedAt: null,
        });
        mocks.verifyStudentAccessForUser.mockResolvedValue({ allowed: true, schoolId: "school-1" });
        mocks.revalidatePath.mockReset();
        mocks.unlink.mockResolvedValue(undefined);
        mocks.transactionDelete.mockResolvedValue({ id: "photo-1" });
        mocks.enqueueCleanup.mockResolvedValue({ count: 1 });
        mocks.transaction.mockImplementation(
            async (callback: (tx: unknown) => Promise<unknown>) =>
                callback({
                    homeVisit: { findFirst: mocks.homeVisitFindFirst },
                    homeVisitPhoto: {
                        delete: mocks.transactionDelete,
                        findUnique: mocks.findUnique,
                    },
                    user: { findUnique: mocks.userFindUnique },
                    uploadDeletionTombstone: { createMany: vi.fn() },
                    fileDeletionOutbox: { createMany: mocks.enqueueCleanup },
                }),
        );
    });

    it("deletes metadata and queues physical cleanup atomically", async () => {
        const result = await deleteHomeVisitPhoto("photo-1");

        expect(result).toEqual({ success: true, message: "ลบรูปภาพสำเร็จ" });
        expect(mocks.transaction).toHaveBeenCalledOnce();
        expect(mocks.transactionDelete).toHaveBeenCalledWith({
            where: { id: "photo-1" },
        });
        expect(mocks.enqueueCleanup).toHaveBeenCalledWith({
            data: [{ fileUrl: "/api/uploads/home-visits/photo.png" }],
            skipDuplicates: true,
        });
        expect(mocks.unlink).not.toHaveBeenCalled();
    });

    it("reports a committed deletion as successful when revalidation fails", async () => {
        mocks.revalidatePath.mockImplementation(() => {
            throw new Error("cache unavailable");
        });

        const result = await deleteHomeVisitPhoto("photo-1");

        expect(result).toEqual({ success: true, message: "ลบรูปภาพสำเร็จ" });
        expect(mocks.transaction).toHaveBeenCalledOnce();
        expect(mocks.logError).toHaveBeenCalledOnce();
    });
});
