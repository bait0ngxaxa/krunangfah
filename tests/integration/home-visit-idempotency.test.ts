import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { createMockUsers, mockSession, setupAuthMocks } from "./helpers/auth-mock";
import {
    createTestAcademicYear,
    createTestPhqResult,
    createTestSchool,
    createTestStudent,
    createTestTeacher,
    createTestUser,
} from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";
import { runContenders } from "./helpers/contention";
import { prisma } from "@/lib/database/prisma";
import { revalidatePath } from "next/cache";
import { LATEST_CARE_RECORD_ONLY_MESSAGE } from "@/lib/actions/care-record-current-policy";

setupAuthMocks();

const { createHomeVisit, deleteHomeVisit, getHomeVisits } =
    await import("@/lib/actions/home-visit.actions");

type Request = Parameters<typeof createHomeVisit>[0];
const users = createMockUsers("visit-receipt");
const advisoryClass = "ม.2/5";
const keys: string[] = [];
let schoolId: string;
let studentId: string;
let termId: string;

const newKey = () => {
    const key = crypto.randomUUID();
    keys.push(key);
    return key;
};
const newRequest = (overrides: Partial<Request> = {}): Request => ({
    studentId,
    academicYearId: termId,
    idempotencyKey: newKey(),
    visitDate: new Date("2024-06-01"),
    description: "เยี่ยมบ้านสังเคราะห์",
    nextScheduledDate: new Date("2024-07-01"),
    ...overrides,
});
const visits = () => prisma.homeVisit.findMany({ where: { studentId }, orderBy: { visitNumber: "asc" } });
const receipts = () => prisma.homeVisitCreationReceipt.findMany({ where: { key: { in: keys } } });
const studentLock = (tx: Prisma.TransactionClient) =>
    tx.$queryRaw`SELECT id FROM students WHERE id = ${studentId} FOR UPDATE`;
const create = async (request: Request): Promise<string> => {
    const result = await createHomeVisit(request);
    if (result.status !== "success") throw new Error(`Expected a visit, received ${result.status}`);
    return result.visitId;
};

type Transaction = (
    callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: object,
) => Promise<unknown>;
/** Runs the next transactions through a wrapper around the real client. */
function interceptTransaction(
    wrap: (run: Transaction, ...args: Parameters<Transaction>) => Promise<unknown>,
) {
    const run = prisma.$transaction.bind(prisma) as unknown as Transaction;
    return vi.spyOn(prisma, "$transaction").mockImplementation(
        ((...args: Parameters<Transaction>) => wrap(run, ...args)) as never,
    );
}
const knownError = (code: string, target?: string[]) =>
    new Prisma.PrismaClientKnownRequestError("Synthetic", { code, clientVersion: "test", meta: { target } });

beforeEach(async () => {
    keys.length = 0;
    schoolId = (await createTestSchool()).id;
    await createTestUser(users.schoolAdmin, schoolId);
    await createTestUser(users.classTeacher, schoolId);
    await createTestTeacher(users.classTeacher.id, { advisoryClass });
    termId = (await createTestAcademicYear({ year: 2793 })).id;
    studentId = (await createTestStudent(schoolId, { class: advisoryClass })).id;
    await createTestPhqResult(studentId, termId, users.classTeacher.id);
    mockSession(users.classTeacher);
});

afterEach(async () => {
    vi.restoreAllMocks();
    await prisma.homeVisitCreationReceipt.deleteMany({ where: { key: { in: keys } } });
    await cleanupAll();
});

describe("creation and replay", () => {
    it("replays the original visit with its photos and allocates no visit number", async () => {
        const request = newRequest();
        const visitId = await create(request);
        const [saved] = await visits();
        expect(saved).toMatchObject({ id: visitId, visitNumber: 1, teacherRole: `ครูประจำชั้น ห้อง ${advisoryClass}` });
        expect(await receipts()).toEqual([expect.objectContaining({
            key: request.idempotencyKey, academicYearId: termId, visitId,
        })]);
        const photo = await prisma.homeVisitPhoto.create({
            data: {
                homeVisitId: visitId, slot: 1, fileName: "a.png",
                fileUrl: `/api/uploads/home-visits/${visitId}.png`, fileType: "image/png", fileSize: 1,
            },
            select: { id: true, fileName: true, fileUrl: true, fileType: true, fileSize: true },
        });
        // A renamed teacher is still replaying the same request.
        await prisma.teacher.update({ where: { userId: users.classTeacher.id }, data: { firstName: "ชื่อใหม่" } });

        expect(await createHomeVisit({ ...request, idempotencyKey: request.idempotencyKey.toUpperCase() }))
            .toEqual({ status: "success", visitId, replayed: true, photos: [photo] });
        expect(await visits()).toEqual([saved]);
        expect(await receipts()).toHaveLength(1);
    });

    it("creates separate visits for identical data under different keys, and keeps legacy visits usable", async () => {
        const legacy = await prisma.homeVisit.create({
            data: {
                studentId, academicYearId: termId, visitNumber: 1, visitDate: new Date("2024-05-20"),
                description: "รายการเดิม", teacherName: "ครู", teacherRole: "ครู",
            },
        });
        await create(newRequest());
        await create(newRequest());
        expect((await visits()).map((visit) => visit.visitNumber)).toEqual([1, 2, 3]);
        expect((await getHomeVisits(studentId)).status).toBe("success");
        expect(await deleteHomeVisit(legacy.id)).toEqual({ success: true });
    });

    it.each<[string, Partial<Request>]>([
        ["description", { description: "ข้อความอื่น" }],
        ["visit date", { visitDate: new Date("2024-06-02") }],
        ["next date", { nextScheduledDate: undefined }],
    ])("reports a conflict when a key is reused with another %s", async (_, change) => {
        const request = newRequest();
        await create(request);
        const before = await visits();
        const result = await createHomeVisit({ ...request, ...change });
        expect(result).toEqual({ status: "conflict", message: expect.any(String) });
        expect(await visits()).toEqual(before);
    });

    it.each([undefined, "", "not-a-uuid"])("rejects key %s without creating one", async (key) => {
        const result = await createHomeVisit({ ...newRequest(), idempotencyKey: key as string });
        expect(result).toMatchObject({ status: "rejected", message: expect.stringContaining("โหลดหน้าใหม่") });
        expect(await visits()).toEqual([]);
    });
});

describe("concurrent creation", () => {
    it("converges overlapping identical requests on one visit", async () => {
        const request = newRequest();
        const submit = () => createHomeVisit(request);
        const results = await runContenders(studentLock, submit, submit, submit);
        const [visit, ...others] = await visits();
        expect(others).toEqual([]);
        expect(visit.visitNumber).toBe(1);
        for (const result of results) expect(result).toMatchObject({ status: "success", visitId: visit.id });
        expect(results.filter((result) => "replayed" in result)).toHaveLength(2);
        expect(await receipts()).toHaveLength(1);
        await create(newRequest());
        expect((await visits()).map((row) => row.visitNumber)).toEqual([1, 2]);
    });

    it("gives overlapping independent requests distinct visit numbers", async () => {
        const results = await runContenders(studentLock,
            () => createHomeVisit(newRequest()), () => createHomeVisit(newRequest()));
        expect(results.map((result) => result.status)).toEqual(["success", "success"]);
        const rows = await visits();
        expect(rows.map((row) => row.visitNumber)).toEqual([1, 2]);
        expect((await receipts()).map((row) => row.visitId).sort()).toEqual(rows.map((row) => row.id).sort());
    });

    it("accepts one payload when overlapping requests share a key", async () => {
        const request = newRequest();
        const results = await runContenders(studentLock,
            () => createHomeVisit(request),
            () => createHomeVisit({ ...request, description: "ข้อความอื่น" }));
        expect(results.map((result) => result.status).sort()).toEqual(["conflict", "success"]);
        expect(await visits()).toHaveLength(1);
        expect(await receipts()).toHaveLength(1);
    });
});

describe("rollback and ambiguous outcomes", () => {
    it.each(["before", "after"] as const)("leaves no orphan when the transaction fails %s the receipt insert", async (point) => {
        const request = newRequest();
        const fault = interceptTransaction((run, callback, options) => run(async (tx) => {
            const insert = tx.homeVisitCreationReceipt.create.bind(tx.homeVisitCreationReceipt);
            vi.spyOn(tx.homeVisitCreationReceipt, "create").mockImplementationOnce((async (
                args: Prisma.HomeVisitCreationReceiptCreateArgs,
            ) => {
                if (point === "after") await insert(args);
                throw new Error("Synthetic failure");
            }) as never);
            return callback(tx);
        }, options));
        expect((await createHomeVisit(request)).status).toBe("rejected");
        expect(fault).toHaveBeenCalledTimes(1);
        fault.mockRestore();
        expect(await visits()).toEqual([]);
        expect(await receipts()).toEqual([]);
        await create(request);
    });

    it("recovers the committed visit after its acknowledgement is lost", async () => {
        const request = newRequest();
        const fault = interceptTransaction(async (run, callback, options) => {
            await run(callback, options);
            throw new Error("Synthetic lost acknowledgement");
        });
        expect(await createHomeVisit(request)).toEqual({ status: "unconfirmed" });
        expect(fault).toHaveBeenCalledTimes(1);
        fault.mockRestore();
        const [committed] = await visits();
        expect(await createHomeVisit(request)).toMatchObject({ status: "success", visitId: committed.id, replayed: true });
        expect(await visits()).toEqual([committed]);
    });

    it.each([
        ["P2034", undefined],
        ["P2002", ["key"]],
        ["P2002", ["studentId", "visitNumber"]],
    ])("retries %s on %s once and succeeds", async (code, target) => {
        let failed = false;
        const fault = interceptTransaction((run, callback, options) => run(async (tx) => {
            const result = await callback(tx);
            if (failed) return result;
            failed = true;
            throw knownError(code, target);
        }, options));
        await create(newRequest());
        expect(fault).toHaveBeenCalledTimes(2);
        expect((await visits()).map((visit) => visit.visitNumber)).toEqual([1]);
    });

    it("does not retry an unrelated unique violation", async () => {
        const fault = interceptTransaction(async () => { throw knownError("P2002", ["fileUrl"]); });
        expect((await createHomeVisit(newRequest())).status).toBe("rejected");
        expect(fault).toHaveBeenCalledTimes(1);
    });

    it("stops after five conflicts and leaves the outcome unconfirmed", async () => {
        const fault = interceptTransaction(async () => { throw knownError("P2034"); });
        expect(await createHomeVisit(newRequest())).toEqual({ status: "unconfirmed" });
        expect(fault).toHaveBeenCalledTimes(5);
    });

    it("reports success when only cache revalidation fails", async () => {
        vi.mocked(revalidatePath).mockImplementationOnce(() => { throw new Error("Synthetic cache failure"); });
        const visitId = await create(newRequest());
        expect((await visits()).map((visit) => visit.id)).toEqual([visitId]);
    });
});

describe("authorization, deletion and academic terms", () => {
    it("rejects another actor or student without disclosing the visit", async () => {
        const request = newRequest();
        const visitId = await create(request);
        const sibling = await createTestStudent(schoolId, { studentId: `S${newKey()}`, class: advisoryClass });
        await createTestPhqResult(sibling.id, termId, users.classTeacher.id);
        const results = [await createHomeVisit({ ...request, studentId: sibling.id })];
        mockSession(users.schoolAdmin);
        results.push(await createHomeVisit(request));
        for (const result of results) {
            expect(result).toEqual({ status: "rejected", message: "ไม่สามารถใช้คำขอบันทึกนี้ได้" });
            expect(JSON.stringify(result)).not.toContain(visitId);
        }
        expect(await prisma.homeVisit.count({ where: { studentId: sibling.id } })).toBe(0);
        expect(await visits()).toHaveLength(1);
    });

    it("rejects a replay after access is revoked or the school changes", async () => {
        const request = newRequest();
        await create(request);
        const where = { userId: users.classTeacher.id };
        await prisma.teacher.update({ where, data: { advisoryClass: "ม.3/1" } });
        expect((await createHomeVisit(request)).status).toBe("rejected");
        await prisma.teacher.update({ where, data: { advisoryClass } });

        const otherSchool = await createTestSchool();
        const move = (id: string) => prisma.user.update({
            where: { id: users.classTeacher.id }, data: { schoolId: id },
        });
        await move(otherSchool.id);
        expect((await createHomeVisit(request)).status).toBe("rejected");
        // The same student and actor in another school is a different scope.
        await prisma.student.update({ where: { id: studentId }, data: { schoolId: otherSchool.id } });
        expect(await createHomeVisit(request)).toEqual({ status: "rejected", message: "ไม่สามารถใช้คำขอบันทึกนี้ได้" });
        await prisma.student.update({ where: { id: studentId }, data: { schoolId } });
        await move(schoolId);
        expect((await createHomeVisit(request)).status).toBe("success");
        expect(await visits()).toHaveLength(1);
    });

    it.each(["soft", "permanent"] as const)("does not recreate a visit after %s deletion", async (kind) => {
        const request = newRequest();
        const visitId = await create(request);
        if (kind === "soft") expect(await deleteHomeVisit(visitId)).toEqual({ success: true });
        else await prisma.homeVisit.delete({ where: { id: visitId } });
        const before = await visits();
        const result = await createHomeVisit(request);
        expect(result).toEqual({ status: "unavailable", message: expect.any(String) });
        expect(await visits()).toEqual(before);
        expect(await receipts()).toHaveLength(1);
    });

    it("replays into the original term after the default term and screening change", async () => {
        const previous = await prisma.academicYear.findMany({ where: { isCurrent: true }, select: { id: true } });
        const setCurrent = async (id: string) => {
            await prisma.academicYear.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
            await prisma.academicYear.update({ where: { id }, data: { isCurrent: true } });
        };
        try {
            await setCurrent(termId);
            const request = newRequest({ academicYearId: undefined });
            const visitId = await create(request);
            const newer = await createTestAcademicYear({
                year: 2794, startDate: new Date("2025-05-01"), endDate: new Date("2025-10-31"),
            });
            await createTestPhqResult(studentId, newer.id, users.classTeacher.id);
            await setCurrent(newer.id);

            expect(await createHomeVisit(request)).toMatchObject({ visitId, replayed: true });
            expect(await createHomeVisit({ ...request, academicYearId: termId })).toMatchObject({ visitId, replayed: true });
            expect((await createHomeVisit({ ...request, academicYearId: newer.id })).status).toBe("rejected");
            // The replay exemption never extends to a new historical write.
            expect(await createHomeVisit(newRequest())).toEqual({
                status: "rejected", message: LATEST_CARE_RECORD_ONLY_MESSAGE,
            });
            expect((await visits()).map((visit) => visit.academicYearId)).toEqual([termId]);
        } finally {
            await prisma.academicYear.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
            for (const { id } of previous) {
                await prisma.academicYear.update({ where: { id }, data: { isCurrent: true } });
            }
        }
    });

    it("leaves no receipt when a new request is rejected", async () => {
        expect((await createHomeVisit(newRequest({
            visitDate: new Date("2023-01-01"), nextScheduledDate: undefined,
        }))).status).toBe("rejected");
        expect(await visits()).toEqual([]);
        expect(await receipts()).toEqual([]);
    });
});
