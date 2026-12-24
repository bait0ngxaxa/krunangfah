import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { createMockUsers, mockSession, setupAuthMocks } from "./helpers/auth-mock";
import { createTestAcademicYear, createTestSchool, createTestStudent, createTestUser, getCreatedIds } from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";
import { lockEmail } from "@/lib/database/email-lock";
import { prisma } from "@/lib/database/prisma";
import { hashToken } from "@/lib/auth/token";

setupAuthMocks();
vi.mock("@/lib/auth/session-store", () => ({ invalidateUserSessionCaches: vi.fn(async () => {}) }));

const lifecycle = await import("@/lib/actions/data-management/mutations");
const events = await import("@/lib/actions/data-management/mutation-helpers");
const teacher = await import("@/lib/actions/teacher-invite/mutations");
const admin = await import("@/lib/actions/school-admin-invite.actions");
const roster = await import("@/lib/actions/teacher-roster.actions");

const { systemAdmin, schoolAdmin } = createMockUsers("integrity");
const password = "StrongPassword123!";
let schoolId: string;
let email: string;
const input = (id = schoolId) => ({ id, actor: systemAdmin, reason: "ตรวจสอบการเปลี่ยนสถานะ" });
const fields = {
    firstName: "สมชาย", lastName: "ใจดี", age: 32, userRole: "class_teacher",
    advisoryClass: "ม.1/1", schoolRole: "ครู", projectRole: "care",
} as const;
const issue = (entry?: { id: string; updatedAt: Date }) =>
    teacher.createTeacherInvite({ ...fields, email, age: "32" }, entry?.id, entry?.updatedAt);
const addEntry = () => prisma.schoolTeacherRoster.create({ data: { ...fields, schoolId, email } });
const audit = (targetId: string) => prisma.dataManagementEvent.findMany({ where: { targetId } });
const disable = () => lifecycle.disableSchool(input());

beforeEach(async () => {
    schoolId = (await createTestSchool()).id;
    email = `${schoolId}@test.local`;
    schoolAdmin.schoolId = schoolId;
    await createTestUser(systemAdmin);
    await createTestUser(schoolAdmin, schoolId);
    await prisma.user.update({ where: { id: schoolAdmin.id }, data: { isPrimary: true } });
    mockSession(schoolAdmin);
});

afterEach(async () => {
    vi.restoreAllMocks();
    const ids = getCreatedIds();
    await prisma.dataManagementEvent.deleteMany({ where: { targetId: { in: [...ids.schools, ...ids.students] } } });
    await prisma.schoolAdminInvite.deleteMany({ where: { createdBy: systemAdmin.id } });
    await prisma.teacherInvite.deleteMany({ where: { schoolId: { in: ids.schools } } });
    await prisma.teacher.deleteMany({ where: { user: { email } } });
    await prisma.user.deleteMany({ where: { email } });
    await cleanupAll();
});

// Queue each contender on a separate connection. Observe the entire wait
// chain (including tuple waiters) before releasing the blocker.
type Action = () => Promise<{ success: boolean }>;
async function contend(lock: (tx: Prisma.TransactionClient) => Promise<unknown>, ...actions: Action[]) {
    const requests: ReturnType<Action>[] = [];
    try {
        await prisma.$transaction(async (tx) => {
            await lock(tx);
            for (const action of actions) {
                const request = action();
                requests.push(request);
                const settled = request.then(() => true, () => true);
                const deadline = Date.now() + 3000;
                while (true) {
                    const [row] = await tx.$queryRaw<{ waiting: number }[]>`
                        WITH RECURSIVE blocked(pid) AS (
                            SELECT pg_backend_pid()
                            UNION
                            SELECT l.pid FROM pg_locks l JOIN blocked b
                            ON b.pid = ANY(pg_blocking_pids(l.pid)) WHERE NOT l.granted
                        ) SELECT (count(*) - 1)::int AS waiting FROM blocked
                    `;
                    if (row.waiting === requests.length) break;
                    if (Date.now() >= deadline) throw new Error("Expected overlapping PostgreSQL lock waits");
                    if (await Promise.race([settled, new Promise(resolve => setTimeout(resolve, 10))])) {
                        throw new Error("Contender completed before the blocker released");
                    }
                }
            }
        }, { timeout: 9000 });
    } finally {
        await Promise.allSettled(requests);
    }
    return (await Promise.all(requests)).map(result => result.success);
}

const schoolLock = (tx: Prisma.TransactionClient) =>
    tx.$queryRaw`SELECT id FROM schools WHERE id = ${schoolId} FOR UPDATE`;

it.each(["disable", "mark"] as const)("serializes school disable against %s", async (other) => {
    expect(await contend(schoolLock, disable, other === "disable" ? disable :
        () => lifecycle.markSchoolAsTestData(input()))).toEqual([true, false]);
    expect(await prisma.school.findUniqueOrThrow({ where: { id: schoolId } }))
        .toMatchObject({ disabledAt: expect.any(Date), isTestData: false });
    expect(await audit(schoolId)).toMatchObject([{ action: "DISABLE" }]);
    const restore = () => lifecycle.restoreSchool(input());
    expect(await contend(schoolLock, restore, restore)).toEqual([true, false]);
    expect((await audit(schoolId)).map(e => e.action).sort()).toEqual(["DISABLE", "RESTORE"]);
});

it("keeps pending invites when marking wins against disable", async () => {
    expect((await issue()).success).toBe(true);
    expect(await contend(schoolLock, () => lifecycle.markSchoolAsTestData(input()), disable))
        .toEqual([true, false]);
    expect(await prisma.teacherInvite.count({ where: { schoolId } })).toBe(1);
    expect(await audit(schoolId)).toMatchObject([{ action: "MARK_TEST_DATA" }]);
});

it("rolls back school, invite and roster on audit failure", async () => {
    const entry = await addEntry();
    expect((await issue(entry)).success).toBe(true);
    vi.spyOn(events, "createEvent").mockRejectedValueOnce(new Error("audit unavailable"));
    await expect(disable()).rejects.toThrow("audit unavailable");
    expect(await prisma.school.count({ where: { id: schoolId, disabledAt: null } })).toBe(1);
    expect(await prisma.teacherInvite.count({ where: { schoolId } })).toBe(1);
    expect(await prisma.schoolTeacherRoster.count({ where: { schoolId, inviteSent: true } })).toBe(1);
    expect(await audit(schoolId)).toEqual([]);
});

it.each(["disable", "mark"] as const)("applies class and term counts once against %s", async (other) => {
    await createTestAcademicYear({ year: 2781 });
    const student = await createTestStudent(schoolId);
    const { id } = student;
    const room = await prisma.schoolClass.create({ data: { schoolId, name: student.class, expectedStudentCount: 1 } });
    const lock = (tx: Prisma.TransactionClient) => tx.$queryRaw`SELECT id FROM students WHERE id = ${id} FOR UPDATE`;
    const deactivate = () => lifecycle.disableStudent(input(id));
    const restore = () => lifecycle.restoreStudent(input(id));
    const counts = async (count: number) => {
        expect(await prisma.schoolClass.findUniqueOrThrow({ where: { id: room.id }, include: { terms: true } }))
            .toMatchObject({ expectedStudentCount: count, terms: [{ expectedStudentCount: count }] });
    };
    expect(await contend(lock, deactivate, other === "disable" ? deactivate :
        () => lifecycle.markStudentAsTestData(input(id)))).toEqual([true, false]);
    await counts(0);
    expect(await prisma.student.findUniqueOrThrow({ where: { id } }))
        .toMatchObject({ disabledAt: expect.any(Date), isTestData: false });
    expect(await contend(lock, restore, restore)).toEqual([true, false]);
    await counts(1);
    expect((await audit(id)).map(e => e.action).sort()).toEqual(["DISABLE", "RESTORE"]);
});

it("rolls back student disable when the class is missing", async () => {
    await createTestAcademicYear({ year: 2781 });
    const { id } = await createTestStudent(schoolId);
    expect((await lifecycle.disableStudent(input(id))).success).toBe(false);
    expect(await prisma.student.count({ where: { id, disabledAt: null } })).toBe(1);
    expect(await audit(id)).toEqual([]);
});

it.each([true, false])("coordinates issuance with disable first %s", async (first) => {
    const entry = await addEntry();
    const create = () => issue(entry);
    expect(await contend(schoolLock, first ? disable : create, first ? create : disable)).toEqual([true, !first]);
    expect((await issue()).success).toBe(false);
    expect(await prisma.teacherInvite.count({ where: { schoolId } })).toBe(0);
    expect(await prisma.schoolTeacherRoster.count({ where: { schoolId, inviteSent: true } })).toBe(0);
});

it.each([true, false])("coordinates acceptance with disable first %s", async (first) => {
    const token = (await issue()).inviteLink?.split("/").pop() ?? "";
    const accept = () => teacher.acceptTeacherInvite(token, password);
    expect(await contend(schoolLock, first ? disable : accept, first ? accept : disable)).toEqual([true, !first]);
    expect((await accept()).success).toBe(false);
    expect(await prisma.teacherInvite.count({ where: { schoolId, acceptedAt: null } })).toBe(0);
    expect(await prisma.teacherInvite.count({ where: { schoolId } })).toBe(Number(!first));
    expect(await prisma.user.count({ where: { email } })).toBe(Number(!first));
    expect(await prisma.teacher.count({ where: { user: { email, schoolId } } })).toBe(Number(!first));
});

it.each(["edit", "remove"] as const)("blocks roster %s when issuance wins", async (operation) => {
    const entry = await addEntry();
    const edit = () => roster.updateRosterEntry(entry.id, { ...fields, email, firstName: "สมศรี" });
    const remove = () => roster.removeFromRoster(entry.id);
    expect(await contend(schoolLock, () => issue(entry), operation === "edit" ? edit : remove)).toEqual([true, false]);
    expect((await edit()).success).toBe(false);
    expect((await remove()).success).toBe(false);
    expect(await prisma.teacherInvite.findMany({ where: { schoolId }, include: { roster: true } }))
        .toMatchObject([{ email, roster: { id: entry.id, email, firstName: fields.firstName, inviteSent: true } }]);
});

it.each(["edit", "remove"] as const)("rejects stale selection after roster %s", async (operation) => {
    const entry = await addEntry();
    const change = () => operation === "edit"
        ? roster.updateRosterEntry(entry.id, { ...fields, email, firstName: "สมศรี" })
        : roster.removeFromRoster(entry.id);
    expect(await contend(schoolLock, change, () => issue(entry))).toEqual([true, false]);
    expect(await prisma.teacherInvite.count({ where: { schoolId } })).toBe(0);
});

it("rechecks primary status and school membership despite a stale session", async () => {
    const entry = await addEntry();
    const where = { id: schoolAdmin.id };
    await prisma.user.update({ where, data: { isPrimary: false } });
    expect((await roster.removeFromRoster(entry.id)).success).toBe(false);
    await prisma.user.update({ where, data: { schoolId: (await createTestSchool()).id } });
    expect((await issue(entry)).success).toBe(false);
    expect(await prisma.teacherInvite.count({ where: { email } })).toBe(0);
});

it("rejects stale revoke after expired roster reissue and permits editing an expired entry", async () => {
    const entry = await addEntry();
    const { invite } = await issue(entry);
    if (!invite) throw new Error("Missing teacher invite");
    const where = { id: invite.id };
    const expiresAt = new Date(0);
    await prisma.teacherInvite.update({ where, data: { expiresAt } });
    expect((await roster.updateRosterEntry(entry.id, { ...fields, email })).success).toBe(true);
    const current = await prisma.schoolTeacherRoster.findUniqueOrThrow({ where: { id: entry.id } });
    const replacement = await issue(current);
    expect(replacement.invite?.id).toBe(invite.id);
    expect((await teacher.revokeTeacherInvite(invite.id, expiresAt)).success).toBe(false);
    expect(await prisma.teacherInvite.findUniqueOrThrow({ where }))
        .toMatchObject({ token: hashToken(replacement.inviteLink?.split("/").pop() ?? "") });
});

const adminLock = (tx: Prisma.TransactionClient) =>
    tx.$queryRaw`SELECT id FROM school_admin_invites WHERE email = ${email} FOR UPDATE`;

it("commits only one usable admin link across three normalized creators", async () => {
    mockSession(systemAdmin);
    const links: string[] = [];
    const create = async (value: string) => {
        const result = await admin.createSchoolAdminInvite(value);
        if (result.data) links.push(result.data.inviteUrl);
        return result;
    };
    const results = await contend(tx => tx.$executeRaw`LOCK TABLE school_admin_invites IN SHARE MODE`,
        () => create(email), () => create(email.toUpperCase()), () => create(" " + email + " "));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(links).toHaveLength(1);
    const token = links[0].split("/").pop() ?? "";
    expect(await admin.validateInviteToken(token)).toMatchObject({ email });
    expect(await prisma.schoolAdminInvite.count({ where: { email, usedAt: null } })).toBe(1);
});

it("preserves accepted admin history during creation and rejects an existing user", async () => {
    mockSession(systemAdmin);
    const token = (await admin.createSchoolAdminInvite(email)).data?.inviteUrl.split("/").pop() ?? "";
    const create = () => admin.createSchoolAdminInvite(email);
    // A creator can observe the pending invite without blocking on its row.
    const results = await contend(tx => tx.$executeRaw`LOCK TABLE school_admin_invites IN ACCESS EXCLUSIVE MODE`,
        () => admin.acceptSchoolAdminInvite(token, password), create);
    expect(results).toEqual([true, false]);
    expect((await create()).success).toBe(false);
    expect(await prisma.schoolAdminInvite.findUniqueOrThrow({ where: { email } }))
        .toMatchObject({ usedAt: expect.any(Date) });
});

it("rolls back admin cleanup on insert failure and replaces expired IDs safely", async () => {
    mockSession(systemAdmin);
    const { id } = await prisma.schoolAdminInvite.create({
        data: { email, token: hashToken(email), createdBy: systemAdmin.id, expiresAt: new Date(0) },
    });
    const tokens = await import("@/lib/auth/token");
    const collision = await prisma.schoolAdminInvite.create({
        data: { email: "collision-" + email, token: hashToken("collision"), createdBy: systemAdmin.id, expiresAt: new Date(0) },
    });
    vi.spyOn(tokens, "generateInviteToken").mockReturnValueOnce("collision");
    expect((await admin.createSchoolAdminInvite(email)).success).toBe(false);
    expect(await prisma.schoolAdminInvite.count({ where: { id: { in: [id, collision.id] } } })).toBe(2);
    expect((await admin.createSchoolAdminInvite(email)).success).toBe(true);
    expect((await admin.revokeSchoolAdminInvite(id)).success).toBe(false);
    expect(await prisma.schoolAdminInvite.count({ where: { email, usedAt: null } })).toBe(1);
});

for (const kind of ["teacher", "admin"] as const) {
    it.each(["accept-revoke", "revoke-accept", "accept-accept", "revoke-revoke"])(
        kind + " serializes %s", async (order) => {
            let accept: Action;
            let revoke: Action;
            if (kind === "teacher") {
                const result = await issue(await addEntry());
                const invite = result.invite;
                if (!invite) throw new Error("Missing teacher invite");
                const token = result.inviteLink?.split("/").pop() ?? "";
                accept = () => teacher.acceptTeacherInvite(token, password);
                revoke = () => teacher.revokeTeacherInvite(invite.id, invite.expiresAt);
            } else {
                mockSession(systemAdmin);
                const token = (await admin.createSchoolAdminInvite(email)).data?.inviteUrl.split("/").pop() ?? "";
                const invite = await prisma.schoolAdminInvite.findUniqueOrThrow({ where: { email } });
                accept = () => admin.acceptSchoolAdminInvite(token, password);
                revoke = () => admin.revokeSchoolAdminInvite(invite.id);
            }
            const actions = order.split("-").map(op => op === "accept" ? accept : revoke);
            expect(await contend(kind === "teacher" ? schoolLock : adminLock, ...actions)).toEqual([true, false]);
            const accepted = order.startsWith("accept");
            expect((await revoke()).success).toBe(false);
            expect((await accept()).success).toBe(false);
            expect(await prisma.user.count({ where: { email } })).toBe(Number(accepted));
            expect(await prisma.teacher.count({ where: { user: { email } } })).toBe(Number(kind === "teacher" && accepted));
            if (kind === "teacher") {
                expect(await prisma.teacherInvite.count({ where: { email, acceptedAt: { not: null } } })).toBe(Number(accepted));
                expect(await prisma.schoolTeacherRoster.count({ where: { schoolId, inviteSent: accepted } })).toBe(1);
            } else {
                expect(await prisma.schoolAdminInvite.count({ where: { email, usedAt: { not: null } } })).toBe(Number(accepted));
            }
        },
    );

    it(kind + " rolls back a claim when an account already exists", async () => {
        mockSession(kind === "teacher" ? schoolAdmin : systemAdmin);
        const link = kind === "teacher" ? (await issue()).inviteLink : (await admin.createSchoolAdminInvite(email)).data?.inviteUrl;
        if (!link) throw new Error("Missing invitation");
        await prisma.user.create({ data: { email } });
        const accept = kind === "teacher" ? teacher.acceptTeacherInvite : admin.acceptSchoolAdminInvite;
        expect((await accept(link.split("/").pop() ?? "", password)).success).toBe(false);
        const pending = kind === "teacher" ? await prisma.teacherInvite.count({ where: { email, acceptedAt: null } })
            : await prisma.schoolAdminInvite.count({ where: { email, usedAt: null } });
        expect(pending).toBe(1);
        expect(await prisma.teacher.count({ where: { user: { email } } })).toBe(0);
    });
}

it.each(["school", "roster", "teacher"] as const)("rolls back on a failed %s write", async (stage) => {
    const entry = await addEntry();
    const result = await issue(entry);
    const invite = result.invite;
    if (!invite) throw new Error("Missing teacher invite");
    const transaction = prisma.$transaction.bind(prisma);
    const failure = new Error("Injected write failure");
    const injected = vi.fn((): never => { throw failure; });
    vi.spyOn(prisma, "$transaction").mockImplementationOnce(async (callback, options) => {
        if (typeof callback !== "function") throw new Error("Expected an interactive transaction");
        return transaction(async tx => {
            if (stage === "school") vi.spyOn(tx.school, "update").mockImplementationOnce(injected);
            if (stage === "roster") vi.spyOn(tx.schoolTeacherRoster, "updateMany").mockImplementationOnce(injected);
            if (stage === "teacher") vi.spyOn(tx.teacher, "create").mockImplementationOnce(injected);
            return callback(tx);
        }, options);
    });
    if (stage === "school") {
        await expect(disable()).rejects.toThrow(failure);
    } else {
        const response = stage === "roster"
            ? await teacher.revokeTeacherInvite(invite.id, invite.expiresAt)
            : await teacher.acceptTeacherInvite(result.inviteLink?.split("/").pop() ?? "", password);
        expect(response.success).toBe(false);
    }
    expect(injected).toHaveBeenCalledOnce();
    expect(await prisma.school.count({ where: { id: schoolId, disabledAt: null } })).toBe(1);
    expect(await prisma.teacherInvite.count({ where: { id: invite.id, acceptedAt: null } })).toBe(1);
    expect(await prisma.schoolTeacherRoster.count({ where: { id: entry.id, inviteSent: true } })).toBe(1);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
    expect(await audit(schoolId)).toEqual([]);
});

it("keeps the committed link usable if cache invalidation fails", async () => {
    const cache = await import("next/cache");
    vi.mocked(cache.revalidatePath).mockImplementationOnce(() => { throw new Error("Cache unavailable"); });
    const result = await issue();
    expect(result.success).toBe(true);
    expect(await prisma.teacherInvite.count({
        where: { email, token: hashToken(result.inviteLink?.split("/").pop() ?? "") },
    })).toBe(1);
});

it("refuses a still-pending token at a disabled school", async () => {
    const result = await issue();
    expect(result.success).toBe(true);
    await prisma.school.update({ where: { id: schoolId }, data: { disabledAt: new Date() } });
    expect((await teacher.acceptTeacherInvite(result.inviteLink?.split("/").pop() ?? "", password)).success).toBe(false);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
    expect(await prisma.teacherInvite.count({ where: { email, acceptedAt: null } })).toBe(1);
});

it("keeps inviteSent when revoking an expired sibling of a pending invite", async () => {
    const entry = await addEntry();
    expect((await issue(entry)).success).toBe(true);
    const expired = await prisma.teacherInvite.create({
        data: {
            ...fields, email: "expired-" + email, token: hashToken(email),
            schoolId, invitedById: schoolAdmin.id, rosterId: entry.id, expiresAt: new Date(0),
        },
    });
    expect((await teacher.revokeTeacherInvite(expired.id, expired.expiresAt)).success).toBe(true);
    expect(await prisma.schoolTeacherRoster.count({ where: { schoolId, inviteSent: true } })).toBe(1);
    expect(await prisma.teacherInvite.count({ where: { email, rosterId: entry.id } })).toBe(1);
});

async function anotherSchool() {
    const { id } = await createTestSchool();
    const actor = createMockUsers(id).schoolAdmin;
    actor.schoolId = id;
    await createTestUser(actor, id);
    await prisma.user.update({ where: { id: actor.id }, data: { isPrimary: true } });
    const entry = await prisma.schoolTeacherRoster.create({ data: { ...fields, schoolId: id, email } });
    const send = (address = email) => {
        mockSession(actor);
        return teacher.createTeacherInvite({ ...fields, email: address, age: "32" }, entry.id, entry.updatedAt);
    };
    return { id, actor, entry, send };
}

async function expireSource(manual = false) {
    const entry = manual ? undefined : await addEntry();
    const result = await issue(entry);
    if (!result.invite || !result.inviteLink) throw new Error("Source invite missing");
    const invite = await prisma.teacherInvite.update({
        where: { id: result.invite.id }, data: { expiresAt: new Date(0) },
    });
    return { invite, entry, token: result.inviteLink.split("/").pop() ?? "" };
}

it("holds the email lock after the user check until the pending decision", async () => {
    const destination = await anotherSchool();
    const token = (await issue()).inviteLink?.split("/").pop() ?? "";
    const transaction = prisma.$transaction.bind(prisma);
    let acceptance: ReturnType<typeof teacher.acceptTeacherInvite> | undefined;
    let observedWait = false;
    vi.spyOn(prisma, "$transaction").mockImplementationOnce(async (callback, options) => {
        if (typeof callback !== "function") throw new Error("Expected interactive transaction");
        return transaction(async tx => {
            const users: { findUnique: (args: Prisma.UserFindUniqueArgs) => Promise<unknown> } = tx.user;
            const read = users.findUnique.bind(users);
            vi.spyOn(users, "findUnique").mockImplementationOnce(async args => {
                const account = await read(args);
                expect(account).toBeNull();
                acceptance = teacher.acceptTeacherInvite(token, password);
                const settled = acceptance.then(() => true);
                const deadline = Date.now() + 3000;
                while (Date.now() < deadline) {
                    const [row] = await tx.$queryRaw<{ waiting: boolean }[]>`
                        SELECT EXISTS (SELECT 1 FROM pg_locks
                            WHERE locktype = 'advisory' AND NOT granted
                            AND pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS waiting
                    `;
                    if (row.waiting) {
                        observedWait = true;
                        break;
                    }
                    if (await Promise.race([settled, new Promise(resolve => setTimeout(resolve, 10))])) break;
                }
                return account;
            });
            return callback(tx);
        }, options);
    });
    const result = await destination.send();
    expect((await acceptance)?.success).toBe(true);
    expect(result.success).toBe(false);
    expect(result.inviteLink).toBeUndefined();
    expect(observedWait).toBe(true);
    expect(await prisma.user.count({ where: { email, schoolId } })).toBe(1);
    expect(await prisma.teacher.count({ where: { user: { email, schoolId } } })).toBe(1);
    expect(await prisma.teacherInvite.findMany({ where: { email } })).toMatchObject([{ schoolId, acceptedAt: expect.any(Date) }]);
    expect(await prisma.schoolTeacherRoster.count({ where: { id: destination.entry.id, inviteSent: true } })).toBe(0);
});

it.each([false, true])("replaces an expired foreign invitation with a new ID, manual %s", async manual => {
    const source = await expireSource(manual);
    const destination = await anotherSchool();
    const result = await destination.send();
    expect(result.success).toBe(true);
    expect(result.invite?.id).not.toBe(source.invite.id);
    expect(result.invite).toMatchObject({ schoolId: destination.id, rosterId: destination.entry.id });
    expect(await prisma.teacherInvite.count({ where: { id: source.invite.id } })).toBe(0);
    mockSession(schoolAdmin);
    expect((await teacher.revokeTeacherInvite(source.invite.id, source.invite.expiresAt)).success).toBe(false);
    expect((await teacher.acceptTeacherInvite(source.token, password)).success).toBe(false);
    expect(await prisma.schoolTeacherRoster.count({ where: { schoolId, inviteSent: true } })).toBe(0);
    expect(await prisma.schoolTeacherRoster.count({ where: { id: destination.entry.id, inviteSent: true } })).toBe(1);
    expect((await teacher.acceptTeacherInvite(result.inviteLink?.split("/").pop() ?? "", password)).success).toBe(true);
    expect(await prisma.teacher.count({ where: { user: { email, schoolId: destination.id } } })).toBe(1);
});

const emailLock = (tx: Prisma.TransactionClient) => lockEmail(tx, " " + email.toUpperCase() + " ");

it.each(["teacher", "admin"] as const)("rejects issuance after %s acceptance commits first", async kind => {
    const destination = await anotherSchool();
    mockSession(kind === "teacher" ? schoolAdmin : systemAdmin);
    const link = kind === "teacher" ? (await issue()).inviteLink : (await admin.createSchoolAdminInvite(email)).data?.inviteUrl;
    if (!link) throw new Error("Missing invitation");
    const accept = kind === "teacher" ? teacher.acceptTeacherInvite : admin.acceptSchoolAdminInvite;
    // Hold the claim after it has acquired the email lock.
    expect(await contend(kind === "teacher" ? schoolLock : adminLock,
        () => accept(link.split("/").pop() ?? "", password),
        () => destination.send(" " + email.toUpperCase() + " "))).toEqual([true, false]);
    expect((await destination.send()).success).toBe(false);
    expect(await prisma.user.findMany({ where: { email } })).toMatchObject([
        { schoolId: kind === "teacher" ? schoolId : null },
    ]);
    expect(await prisma.teacher.count({ where: { user: { email, schoolId } } })).toBe(Number(kind === "teacher"));
    expect(await prisma.teacherInvite.count({ where: { email, acceptedAt: null } })).toBe(0);
    expect(await prisma.schoolTeacherRoster.count({ where: { id: destination.entry.id, inviteSent: true } })).toBe(0);
});

it.each(["new", "same-school", "foreign"] as const)("serializes normalized %s issuance from two schools", async mode => {
    const first = await anotherSchool();
    const second = await anotherSchool();
    const source = mode === "new" ? undefined : await expireSource();
    const home = mode === "same-school";
    const winner = home ? schoolId : first.id;
    let link: string | undefined;
    const send = async () => {
        const result = home ? await issue() : await first.send();
        link = result.inviteLink;
        return result;
    };
    expect(await contend(emailLock, send, () => second.send("  " + email.toUpperCase() + "  ")))
        .toEqual([true, false]);
    const pending = await prisma.teacherInvite.findMany({ where: { email, acceptedAt: null } });
    expect(pending).toHaveLength(1);
    expect(pending[0].schoolId).toBe(winner);
    if (home) expect(pending[0].id).toBe(source?.invite.id);
    if (mode === "foreign") expect(pending[0].id).not.toBe(source?.invite.id);
    expect(await prisma.schoolTeacherRoster.count({ where: { id: second.entry.id, inviteSent: true } })).toBe(0);
    expect((await teacher.acceptTeacherInvite(link?.split("/").pop() ?? "", password)).success).toBe(true);
    expect(await prisma.user.count({ where: { email, schoolId: winner } })).toBe(1);
});

it.each(["accepted", "pending"] as const)("preserves a source roster with an %s sibling", async status => {
    const { invite } = await expireSource();
    const sibling = await prisma.teacherInvite.create({
        data: {
            ...fields, email: "sibling-" + email, schoolId, invitedById: schoolAdmin.id,
            rosterId: invite.rosterId, token: hashToken(email), expiresAt: new Date(Date.now() + 60000),
            acceptedAt: status === "accepted" ? new Date() : null,
        },
    });
    const destination = await anotherSchool();
    expect((await destination.send()).success).toBe(true);
    expect(await prisma.teacherInvite.findUnique({ where: { id: sibling.id } })).toEqual(sibling);
    expect(await prisma.schoolTeacherRoster.count({ where: { schoolId, inviteSent: true } })).toBe(1);
});

it.each(["revoke", "edit", "remove", "disable"] as const)("coordinates source %s with foreign replacement", async op => {
    const { invite, entry } = await expireSource();
    if (!entry) throw new Error("Missing roster");
    const destination = await anotherSchool();
    const change = () => {
        mockSession(schoolAdmin);
        if (op === "revoke") return teacher.revokeTeacherInvite(invite.id, invite.expiresAt);
        if (op === "edit") return roster.updateRosterEntry(entry.id, { ...fields, email: "new-" + email });
        if (op === "remove") return roster.removeFromRoster(entry.id);
        return disable();
    };
    expect(await contend(schoolLock, () => destination.send(), change)).toEqual([true, op !== "revoke"]);
    expect(await prisma.teacherInvite.findMany({ where: { email } }))
        .toMatchObject([{ schoolId: destination.id, rosterId: destination.entry.id, acceptedAt: null }]);
    expect(await prisma.schoolTeacherRoster.count({ where: { schoolId, inviteSent: true } })).toBe(0);
    expect(await prisma.schoolTeacherRoster.count({ where: { id: destination.entry.id, inviteSent: true } })).toBe(1);
});

it("rejects a disabled destination without touching the expired source", async () => {
    const { invite } = await expireSource();
    const destination = await anotherSchool();
    expect(await contend(tx => tx.$queryRaw`SELECT id FROM schools WHERE id = ${destination.id} FOR UPDATE`,
        () => lifecycle.disableSchool(input(destination.id)), () => destination.send())).toEqual([true, false]);
    expect(await prisma.teacherInvite.findUnique({ where: { id: invite.id } })).toEqual(invite);
    expect(await prisma.schoolTeacherRoster.count({ where: { schoolId, inviteSent: true } })).toBe(1);
    expect(await prisma.schoolTeacherRoster.count({ where: { id: destination.entry.id, inviteSent: true } })).toBe(0);
});

it("rechecks destination authority even when the source has been disabled", async () => {
    const { invite } = await expireSource();
    const destination = await anotherSchool();
    await prisma.school.update({ where: { id: schoolId }, data: { disabledAt: new Date() } });
    await prisma.user.update({ where: { id: destination.actor.id }, data: { role: "class_teacher" } });
    expect((await destination.send()).success).toBe(false);
    expect(await prisma.teacherInvite.findUnique({ where: { id: invite.id } })).toEqual(invite);
    expect(await prisma.schoolTeacherRoster.count({ where: { schoolId, inviteSent: true } })).toBe(1);
});

it.each(["cleanup", "reconciliation", "creation", "destination flag"] as const)(
    "rolls back foreign replacement after %s", async stage => {
        const { invite } = await expireSource();
        const destination = await anotherSchool();
        const before = await prisma.schoolTeacherRoster.findMany({ where: { email }, orderBy: { id: "asc" } });
        const transaction = prisma.$transaction.bind(prisma);
        const fail = vi.fn((): never => { throw new Error("Injected replacement failure"); });
        vi.spyOn(prisma, "$transaction").mockImplementationOnce(async (callback, options) => {
            if (typeof callback !== "function") throw new Error("Expected interactive transaction");
            return transaction(async tx => {
                if (stage === "cleanup") vi.spyOn(tx.schoolTeacherRoster, "updateMany").mockImplementationOnce(fail);
                if (stage === "reconciliation") vi.spyOn(tx.teacherInvite, "create").mockImplementationOnce(fail);
                if (stage === "creation") vi.spyOn(tx.schoolTeacherRoster, "update").mockImplementationOnce(fail);
                const response = await callback(tx);
                if (stage === "destination flag") {
                    expect(await tx.schoolTeacherRoster.count({ where: { id: destination.entry.id, inviteSent: true } })).toBe(1);
                    fail();
                }
                return response;
            }, options);
        });
        const result = await destination.send();
        expect(fail).toHaveBeenCalledOnce();
        expect(result.success).toBe(false);
        expect(result.inviteLink).toBeUndefined();
        expect(await prisma.teacherInvite.findMany({ where: { email } })).toEqual([invite]);
        expect(await prisma.schoolTeacherRoster.findMany({ where: { email }, orderBy: { id: "asc" } })).toEqual(before);
        expect((await destination.send()).success).toBe(true);
    },
);

it("lets unrelated email identities proceed and releases the lock after rollback", async () => {
    const destination = await anotherSchool();
    await expect(prisma.$transaction(async tx => {
        await emailLock(tx);
        mockSession(destination.actor);
        const unrelated = await teacher.createTeacherInvite({ ...fields, email: "other-" + email, age: "32" });
        expect(unrelated.success).toBe(true);
        throw new Error("Release identity");
    }, { timeout: 3000 })).rejects.toThrow("Release identity");
    expect((await destination.send()).success).toBe(true);
    expect(await prisma.teacherInvite.count({ where: { schoolId: destination.id } })).toBe(2);
});

it.each(["teacher", "admin"] as const)("allows both types but creates just one account when %s wins", async winner => {
    const teacherLink = (await issue()).inviteLink;
    mockSession(systemAdmin);
    const adminLink = (await admin.createSchoolAdminInvite(email)).data?.inviteUrl;
    if (!teacherLink || !adminLink) throw new Error("Expected both invitation types");
    const acceptTeacher = () => teacher.acceptTeacherInvite(teacherLink.split("/").pop() ?? "", password);
    const acceptAdmin = () => admin.acceptSchoolAdminInvite(adminLink.split("/").pop() ?? "", password);
    const teacherWins = winner === "teacher";
    expect(await contend(teacherWins ? schoolLock : adminLock,
        teacherWins ? acceptTeacher : acceptAdmin, teacherWins ? acceptAdmin : acceptTeacher)).toEqual([true, false]);
    expect(await prisma.user.findMany({ where: { email }, select: { schoolId: true } }))
        .toEqual([{ schoolId: teacherWins ? schoolId : null }]);
    expect(await prisma.teacher.count({ where: { user: { email } } })).toBe(Number(teacherWins));
    expect(await prisma.teacherInvite.count({ where: { email, acceptedAt: null } })).toBe(Number(!teacherWins));
    expect(await prisma.schoolAdminInvite.count({ where: { email, usedAt: null } })).toBe(Number(teacherWins));
});

it("coordinates basic account creation with roster validation and issuance", async () => {
    const { createUser } = await import("@/lib/auth/user");
    const destination = await anotherSchool();
    expect(await contend(emailLock,
        () => createUser({ email: email.toUpperCase(), password }),
        () => roster.addTeacherToRoster({ ...fields, email }),
        () => destination.send())).toEqual([true, false, false]);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    expect(await prisma.teacherInvite.count({ where: { email } })).toBe(0);
    expect(await prisma.schoolTeacherRoster.count({ where: { email, inviteSent: true } })).toBe(0);
    expect(await prisma.schoolTeacherRoster.count({ where: { schoolId } })).toBe(0);
});
