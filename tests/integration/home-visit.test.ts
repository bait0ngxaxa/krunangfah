/**
 * Integration Test: Home Visit
 *
 * Tests visit number auto-increment and academic year filtering fallback
 * using real Prisma + mocked auth.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { readdir, unlink } from "fs/promises";
import { basename, join } from "path";
import {
    setupAuthMocks,
    mockSession,
    createMockUsers,
} from "./helpers/auth-mock";
import {
    createTestSchool,
    createTestUser,
    createTestTeacher,
    createTestStudent,
    createTestAcademicYear,
    createTestPhqResult,
} from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";
import { prisma } from "@/lib/database/prisma";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import type { QueryResult } from "@/lib/actions/query-result";
import { LATEST_CARE_RECORD_ONLY_MESSAGE } from "@/lib/actions/care-record-current-policy";

const redisLockMocks = vi.hoisted(() => ({
    acquireRedisLock: vi.fn(),
    releaseRedisLock: vi.fn(),
}));

vi.mock("@/lib/cache/redis-lock", () => ({
    acquireRedisLock: redisLockMocks.acquireRedisLock,
    releaseRedisLock: redisLockMocks.releaseRedisLock,
}));

redisLockMocks.acquireRedisLock.mockResolvedValue({
    status: "unavailable",
    reason: "client_unavailable",
});
redisLockMocks.releaseRedisLock.mockResolvedValue(undefined);

vi.mock("@/lib/utils/server-image-compression", () => ({
    compressWorksheetImageBuffer: vi.fn(async (buffer: Buffer) => ({
        buffer,
        extension: "png" as const,
        mimeType: "image/png" as const,
    })),
    isSupportedWorksheetImageExtension: vi.fn(() => true),
}));

function getQueryData<T>(result: QueryResult<T>): T {
    if (result.status === "success" || result.status === "empty") return result.data;
    throw new Error(`Expected query data, received ${result.status}`);
}

setupAuthMocks();

const USERS = createMockUsers("hv");

const { createHomeVisit: submitHomeVisit, deleteHomeVisit, getHomeVisits } =
    await import("@/lib/actions/home-visit.actions");
const { uploadHomeVisitPhoto, deleteHomeVisitPhoto } =
    await import("@/lib/actions/home-visit-photo.actions");

/** Each call is an independent request unless the test supplies its key. */
const createHomeVisit = (
    data: Omit<Parameters<typeof submitHomeVisit>[0], "idempotencyKey">,
): ReturnType<typeof submitHomeVisit> =>
    submitHomeVisit({ ...data, idempotencyKey: crypto.randomUUID() });

describe("Integration: Home Visits", () => {
    let studentId: string;
    let academicYearId: string;
    let historicalAcademicYearId: string;
    let historicalAcademicYearStartDate: Date;
    let academicYearStartDate: Date;
    let academicYearEndDate: Date;

    beforeAll(async () => {
        const school = await createTestSchool();
        const academicYear = await createTestAcademicYear({
            year: 2597,
            semester: 1,
        });
        const historicalAcademicYear = await createTestAcademicYear({
            year: 2596,
            semester: 1,
        });
        academicYearId = academicYear.id;
        historicalAcademicYearId = historicalAcademicYear.id;
        historicalAcademicYearStartDate = historicalAcademicYear.startDate;
        academicYearStartDate = academicYear.startDate;
        academicYearEndDate = academicYear.endDate;

        USERS.classTeacher.schoolId = school.id;

        await createTestUser(USERS.classTeacher, school.id);
        await createTestTeacher(USERS.classTeacher.id, {
            advisoryClass: "ม.2/6",
        });

        const student = await createTestStudent(school.id, { class: "ม.2/6" });
        studentId = student.id;
        await createTestPhqResult(
            student.id,
            academicYear.id,
            USERS.classTeacher.id,
        );
    });

    afterAll(async () => {
        const photos = await prisma.homeVisitPhoto.findMany({
            where: { homeVisit: { studentId } },
            select: { fileUrl: true },
        });
        await Promise.all(
            photos.map((photo) =>
                unlink(
                    join(
                        process.cwd(),
                        ".data",
                        "uploads",
                        "home-visits",
                        basename(photo.fileUrl),
                    ),
                ).catch(() => {}),
            ),
        );
        await prisma.fileDeletionOutbox
            .deleteMany({
                where: { fileUrl: { in: photos.map((photo) => photo.fileUrl) } },
            })
            .catch(() => {});
        await prisma.homeVisit.deleteMany({ where: { studentId } }).catch(() => {});
        await cleanupAll();
    });

    it("should create visit with incrementing visitNumber and academicYearId", async () => {
        mockSession(USERS.classTeacher);

        const first = await createHomeVisit({
            studentId,
            academicYearId,
            visitDate: addDays(academicYearStartDate, 1),
            description: "เยี่ยมบ้านครั้งที่ 1",
        });
        expect(first.status).toBe("success");

        const second = await createHomeVisit({
            studentId,
            academicYearId,
            visitDate: addDays(academicYearStartDate, 2),
            description: "เยี่ยมบ้านครั้งที่ 2",
        });
        expect(second.status).toBe("success");

        const allVisits = await prisma.homeVisit.findMany({
            where: { studentId },
            orderBy: { visitNumber: "asc" },
            select: { visitNumber: true, academicYearId: true },
        });
        expect(allVisits[0]?.visitNumber).toBe(1);
        expect(allVisits[1]?.visitNumber).toBe(2);
        expect(allVisits[0]?.academicYearId).toBe(academicYearId);
        expect(allVisits[1]?.academicYearId).toBe(academicYearId);
    });

    it("rejects a visit date outside the selected academic year", async () => {
        mockSession(USERS.classTeacher);

        const result = await createHomeVisit({
            studentId,
            academicYearId,
            visitDate: addDays(academicYearEndDate, 1),
            description: "วันที่อยู่นอกช่วงปีการศึกษาที่เลือก",
        });

        expect(result).toEqual({
            status: "rejected",
            message: "วันที่เยี่ยมบ้านต้องอยู่ในช่วงปี/เทอมที่เลือก",
        });
        await expect(
            prisma.homeVisit.count({ where: { studentId } }),
        ).resolves.toBe(2);
    });

    it("returns the committed visit ID if path revalidation throws", async () => {
        mockSession(USERS.classTeacher);
        const description = "บันทึกทดสอบหลัง commit";
        vi.mocked(revalidatePath).mockImplementationOnce(() => {
            throw new Error("Synthetic cache failure after commit");
        });

        const result = await createHomeVisit({
            studentId,
            academicYearId,
            visitDate: addDays(academicYearStartDate, 1),
            description,
        });

        const records = await prisma.homeVisit.findMany({
            where: { studentId, academicYearId, description },
            select: { id: true },
        });
        try {
            expect(records).toHaveLength(1);
            expect(result).toEqual({ status: "success", visitId: records[0]?.id });
        } finally {
            await prisma.homeVisit.deleteMany({ where: { studentId, description } });
        }
    });

    it("rejects validation and authorization failures before writing", async () => {
        const request = {
            studentId, academicYearId,
            visitDate: addDays(academicYearStartDate, 1),
            description: "บันทึกทดสอบการปฏิเสธ",
        };
        mockSession(USERS.classTeacher);
        await expect(createHomeVisit({ ...request, description: "" }))
            .resolves.toMatchObject({ status: "rejected" });
        mockSession(USERS.systemAdmin);
        await expect(createHomeVisit(request)).resolves.toMatchObject({ status: "rejected" });
        await expect(prisma.homeVisit.count({ where: { studentId } })).resolves.toBe(2);
    });

    it("rejects a transaction that rolls back before its callback returns", async () => {
        mockSession(USERS.classTeacher);
        const description = "บันทึกทดสอบ rollback";
        const transaction = prisma.$transaction.bind(prisma);
        const fault = vi.spyOn(prisma, "$transaction").mockImplementationOnce(async (callback, options) => {
            if (typeof callback !== "function") throw new Error("Expected an interactive transaction");
            return transaction(async (tx) => {
                const delegate: { create: (input: Prisma.HomeVisitCreateArgs) => Promise<unknown> } = tx.homeVisit;
                const create = delegate.create.bind(delegate);
                const write = vi.spyOn(delegate, "create").mockImplementationOnce(async (input) => {
                    await create(input);
                    throw new Error("Synthetic failure after insert and before callback completion");
                });
                try {
                    return await callback(tx);
                } finally {
                    write.mockRestore();
                }
            }, options);
        });
        try {
            await expect(createHomeVisit({
                studentId, academicYearId, description,
                visitDate: addDays(academicYearStartDate, 1),
            })).resolves.toMatchObject({ status: "rejected" });
            await expect(prisma.homeVisit.count({ where: { studentId, description } })).resolves.toBe(0);
        } finally {
            fault.mockRestore();
        }
    });

    it("keeps a lost commit acknowledgement unconfirmed and does not retry", async () => {
        mockSession(USERS.classTeacher);
        const description = "บันทึกทดสอบผล commit ไม่ชัดเจน";
        const transaction = prisma.$transaction.bind(prisma);
        const fault = vi.spyOn(prisma, "$transaction").mockImplementationOnce(async (callback, options) => {
            if (typeof callback !== "function") throw new Error("Expected an interactive transaction");
            await transaction(callback, options);
            throw new Error("Synthetic lost commit acknowledgement");
        });
        try {
            await expect(createHomeVisit({
                studentId, academicYearId, description,
                visitDate: addDays(academicYearStartDate, 1),
            })).resolves.toEqual({ status: "unconfirmed" });
            expect(fault).toHaveBeenCalledTimes(1);
            await expect(prisma.homeVisit.count({ where: { studentId, description } })).resolves.toBe(1);
        } finally {
            fault.mockRestore();
            await prisma.homeVisit.deleteMany({ where: { studentId, description } });
        }
    });

    it("should not reuse the latest soft-deleted visit number", async () => {
        mockSession(USERS.classTeacher);
        await prisma.homeVisit.updateMany({
            where: { studentId, visitNumber: 2 },
            data: { deletedAt: new Date() },
        });

        const result = await createHomeVisit({
            studentId,
            academicYearId,
            visitDate: addDays(academicYearStartDate, 3),
            description: "Visit after soft delete",
        });

        expect(result.status).toBe("success");
        const createdVisit = await prisma.homeVisit.findUnique({
            where: {
                studentId_visitNumber: { studentId, visitNumber: 3 },
            },
            select: { visitNumber: true },
        });
        expect(createdVisit?.visitNumber).toBe(3);
    });

    it("should include legacy visits without academicYearId via date-range fallback", async () => {
        mockSession(USERS.classTeacher);

        await prisma.homeVisit.create({
            data: {
                studentId,
                visitNumber: 999,
                visitDate: new Date("2026-04-30T12:00:00"),
                description: "legacy home visit",
                teacherName: "ครู legacy",
                teacherRole: "ครูประจำชั้น",
                createdById: USERS.classTeacher.id,
            },
        });

        const result = getQueryData(
            await getHomeVisits(studentId, {
                academicYearId,
                dateRange: {
                    startDate: new Date("2026-04-01T00:00:00"),
                    endDate: new Date("2026-04-30T23:59:59.999"),
                },
            }),
        );

        expect(result.visits.some((visit) => visit.visitNumber === 999)).toBe(
            true,
        );
    });

    it("rejects creating a home visit in a historical academic term", async () => {
        mockSession(USERS.classTeacher);

        const result = await createHomeVisit({
            studentId,
            academicYearId: historicalAcademicYearId,
            visitDate: addDays(historicalAcademicYearStartDate, 6),
            description: "ไม่ควรเพิ่มข้อมูลเยี่ยมบ้านย้อนหลัง",
        });

        expect(result).toEqual({
            status: "rejected",
            message: LATEST_CARE_RECORD_ONLY_MESSAGE,
        });
        await expect(
            prisma.homeVisit.count({
                where: { studentId, academicYearId: historicalAcademicYearId },
            }),
        ).resolves.toBe(0);
    });

    it("rejects deleting a historical home visit", async () => {
        const historicalVisit = await createHistoricalVisit(2000);
        mockSession(USERS.classTeacher);

        const result = await deleteHomeVisit(historicalVisit.id);

        expect(result.success).toBe(false);
        await expect(
            prisma.homeVisit.findUnique({
                where: { id: historicalVisit.id },
                select: { deletedAt: true },
            }),
        ).resolves.toEqual({ deletedAt: null });
    });

    it("rejects uploading a photo to a historical home visit", async () => {
        const historicalVisit = await createHistoricalVisit(2001);
        mockSession(USERS.classTeacher);

        const result = await uploadHomeVisitPhoto(
            historicalVisit.id,
            createHomeVisitPhotoFormData(2001),
        );

        expect(result.success).toBe(false);
        await expect(
            prisma.homeVisitPhoto.count({
                where: { homeVisitId: historicalVisit.id },
            }),
        ).resolves.toBe(0);
    });

    it("rejects deleting a photo from a historical home visit", async () => {
        const historicalVisit = await createHistoricalVisit(2002);
        const photo = await prisma.homeVisitPhoto.create({
            data: {
                homeVisitId: historicalVisit.id,
                slot: 1,
                fileName: "historical-photo.png",
                fileUrl: `/api/uploads/home-visits/historical-${Date.now()}.png`,
                fileType: "image/png",
                fileSize: 8,
            },
        });
        mockSession(USERS.classTeacher);

        const result = await deleteHomeVisitPhoto(photo.id);

        expect(result.success).toBe(false);
        await expect(
            prisma.homeVisitPhoto.findUnique({ where: { id: photo.id } }),
        ).resolves.not.toBeNull();
    });

    it("keeps historical care records readable after the student transfers", async () => {
        const historicalVisit = await createHistoricalVisit(2003);
        await prisma.student.update({
            where: { id: studentId },
            data: {
                status: "TRANSFERRED",
                statusChangedAt: new Date(),
                leftAt: new Date(),
            },
        });
        mockSession(USERS.classTeacher);

        try {
            const result = getQueryData(
                await getHomeVisits(studentId, {
                    academicYearId: historicalAcademicYearId,
                }),
            );

            expect(result.visits.map((visit) => visit.id)).toContain(
                historicalVisit.id,
            );
        } finally {
            await prisma.student.update({
                where: { id: studentId },
                data: {
                    status: "ACTIVE",
                    statusChangedAt: new Date(),
                    leftAt: null,
                },
            });
        }
    });

    it("keeps concurrent photo uploads within five slots", async () => {
        const visit = await prisma.homeVisit.create({
            data: {
                studentId,
                academicYearId,
                visitNumber: 1000,
                visitDate: new Date("2026-06-21"),
                description: "การเยี่ยมบ้านสำหรับทดสอบอัปโหลดรูปภาพพร้อมกัน",
                teacherName: "ครูทดสอบ",
                teacherRole: "ครูประจำชั้น",
                createdById: USERS.classTeacher.id,
            },
        });

        mockSession(USERS.classTeacher);
        redisLockMocks.acquireRedisLock.mockClear();
        const uploadDir = join(
            process.cwd(),
            ".data",
            "uploads",
            "home-visits",
        );
        const filesBeforeUpload = new Set(
            await readdir(uploadDir).catch(() => [] as string[]),
        );
        const dateNow = vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
        try {
            const results = await Promise.all(
                Array.from({ length: 10 }, (_, index) =>
                    uploadHomeVisitPhoto(
                        visit.id,
                        createHomeVisitPhotoFormData(index),
                    ),
                ),
            );
            const photos = await prisma.homeVisitPhoto.findMany({
                where: { homeVisitId: visit.id },
                select: { slot: true, fileUrl: true },
            });
            const successfulResults = results.filter((result) => result.success);
            const limitResults = results.filter(
                (result) => result.error === "UPLOAD_LIMIT_REACHED",
            );

            expect(redisLockMocks.acquireRedisLock).toHaveBeenCalledTimes(10);
            expect(successfulResults).toHaveLength(5);
            expect(limitResults).toHaveLength(5);
            expect(photos.length).toBe(successfulResults.length);
            expect(new Set(photos.map((photo) => photo.slot)).size).toBe(
                photos.length,
            );
            expect(new Set(photos.map((photo) => photo.fileUrl)).size).toBe(
                photos.length,
            );
            const filesAfterUpload = new Set(
                await readdir(uploadDir).catch(() => [] as string[]),
            );
            const newFiles = [...filesAfterUpload].filter(
                (fileName) => !filesBeforeUpload.has(fileName),
            );
            expect(newFiles).toHaveLength(photos.length);
            expect(new Set(newFiles)).toEqual(
                new Set(photos.map((photo) => basename(photo.fileUrl))),
            );
        } finally {
            dateNow.mockRestore();
        }
    });

    it("rejects photo uploads after the home visit is soft-deleted", async () => {
        const visit = await prisma.homeVisit.create({
            data: {
                studentId,
                academicYearId,
                visitNumber: 1001,
                visitDate: new Date("2026-06-22"),
                description: "การเยี่ยมบ้านสำหรับทดสอบการอัปโหลดหลังลบ",
                teacherName: "ครูทดสอบ",
                teacherRole: "ครูประจำชั้น",
                createdById: USERS.classTeacher.id,
            },
        });

        mockSession(USERS.classTeacher);
        const deleteResult = await deleteHomeVisit(visit.id);
        expect(deleteResult).toEqual({ success: true });
        const uploadDir = join(
            process.cwd(),
            ".data",
            "uploads",
            "home-visits",
        );
        const filesBeforeUpload = new Set(
            await readdir(uploadDir).catch(() => [] as string[]),
        );

        const uploadResult = await uploadHomeVisitPhoto(
            visit.id,
            createHomeVisitPhotoFormData(1001),
        );

        expect(uploadResult).toEqual({
            success: false,
            message: "ไม่พบข้อมูลการเยี่ยมบ้าน",
            error: "UPLOAD_NOT_FOUND",
        });
        await expect(
            prisma.homeVisitPhoto.count({ where: { homeVisitId: visit.id } }),
        ).resolves.toBe(0);
        const filesAfterUpload = new Set(
            await readdir(uploadDir).catch(() => [] as string[]),
        );
        expect(
            [...filesAfterUpload].filter(
                (fileName) => !filesBeforeUpload.has(fileName),
            ),
        ).toHaveLength(0);
    });

    it("keeps photo cleanup consistent when deletion races an upload", async () => {
        mockSession(USERS.classTeacher);

        const visit = await prisma.homeVisit.create({
            data: {
                studentId,
                academicYearId,
                visitNumber: 1100,
                visitDate: new Date("2026-06-23"),
                description: "การเยี่ยมบ้านสำหรับทดสอบ race ระหว่างลบและอัปโหลด",
                teacherName: "ครูทดสอบ",
                teacherRole: "ครูประจำชั้น",
                createdById: USERS.classTeacher.id,
            },
        });

        const [deleteResult, uploadResult] = await Promise.all([
            deleteHomeVisit(visit.id),
            uploadHomeVisitPhoto(visit.id, createHomeVisitPhotoFormData(1100)),
        ]);

        expect(deleteResult.success).toBe(true);
        if (!uploadResult.success) {
            expect(uploadResult.error).toBe("UPLOAD_NOT_FOUND");
        }

        const deletedVisit = await prisma.homeVisit.findUnique({
            where: { id: visit.id },
            select: { deletedAt: true },
        });
        const photos = await prisma.homeVisitPhoto.findMany({
            where: { homeVisitId: visit.id },
            select: { fileUrl: true },
        });
        const queuedFiles = await prisma.fileDeletionOutbox.findMany({
            where: { fileUrl: { in: photos.map((photo) => photo.fileUrl) } },
            select: { fileUrl: true },
        });

        expect(deletedVisit?.deletedAt).not.toBeNull();
        expect(queuedFiles.map((file) => file.fileUrl)).toEqual(
            expect.arrayContaining(photos.map((photo) => photo.fileUrl)),
        );
    });

    async function createHistoricalVisit(visitNumber: number) {
        return prisma.homeVisit.create({
            data: {
                studentId,
                academicYearId: historicalAcademicYearId,
                visitNumber,
                visitDate: addDays(historicalAcademicYearStartDate, 1),
                description: "ข้อมูลเยี่ยมบ้านย้อนหลัง",
                teacherName: "ครูทดสอบ",
                teacherRole: "ครูประจำชั้น",
                createdById: USERS.classTeacher.id,
            },
        });
    }
});

function createHomeVisitPhotoFormData(index: number): FormData {
    const formData = new FormData();
    const pngBytes = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    formData.set(
        "file",
        new File([pngBytes], `photo-${index}.png`, { type: "image/png" }),
    );
    formData.set(
        "uploadRequestId",
        `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    );
    return formData;
}

function addDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
}
