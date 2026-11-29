/**
 * Integration Test: archived class names for the bulk-add preview
 *
 * Re-adding an archived class name restores that class, so the editor reads
 * archived names up front to say "will restore" before anything is written.
 * The read must stay inside the caller's school and require class management,
 * and removal reports whether it deleted or archived the class.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AcademicYear } from "@prisma/client";
import { createMockUsers, mockSession } from "./helpers/auth-mock";
import {
    createTestAcademicYear,
    createTestSchool,
    createTestUser,
} from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";
import { prisma } from "@/lib/database/prisma";

// A synthetic far-future year isolates this suite from real and other suites' terms.
const CURRENT_YEAR = 2741;

vi.mock("@/lib/actions/analytics/cache", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/actions/analytics/cache")>()),
    revalidateAnalyticsCache: vi.fn(),
}));

const USERS = createMockUsers("scarn");

const { getArchivedSchoolClassNames, removeSchoolClass } = await import(
    "@/lib/actions/school-setup.actions"
);

let pastTerm: AcademicYear;
let currentTerm: AcademicYear;
let schoolId = "";
let otherSchoolId = "";

async function createClass(input: {
    school: string;
    name: string;
    terms: AcademicYear[];
    archived?: boolean;
}): Promise<string> {
    const schoolClass = await prisma.schoolClass.create({
        data: {
            schoolId: input.school,
            name: input.name,
            expectedStudentCount: 30,
            archivedAt: input.archived ? new Date() : null,
        },
        select: { id: true },
    });
    await prisma.schoolClassTerm.createMany({
        data: input.terms.map((term) => ({
            schoolClassId: schoolClass.id,
            academicYearId: term.id,
            expectedStudentCount: 30,
        })),
    });
    return schoolClass.id;
}

describe("Integration: archived school class names", () => {
    beforeAll(async () => {
        pastTerm = await createTestAcademicYear({ year: CURRENT_YEAR, semester: 1 });
        currentTerm = await createTestAcademicYear({ year: CURRENT_YEAR, semester: 2 });
        currentTerm = await prisma.academicYear.update({
            where: { id: currentTerm.id },
            data: { isCurrent: true },
        });

        schoolId = (await createTestSchool({ name: "โรงเรียนสังเคราะห์คลังชื่อ" })).id;
        otherSchoolId = (await createTestSchool({ name: "โรงเรียนสังเคราะห์อื่น" })).id;
        USERS.schoolAdmin.schoolId = schoolId;
        USERS.classTeacher.schoolId = schoolId;
        await createTestUser(USERS.schoolAdmin, schoolId);
        await createTestUser(USERS.classTeacher, schoolId);

        await createClass({ school: schoolId, name: "ม.5/2", terms: [pastTerm], archived: true });
        await createClass({ school: schoolId, name: "ม.5/1", terms: [pastTerm], archived: true });
        await createClass({ school: schoolId, name: "ม.5/3", terms: [currentTerm] });
        await createClass({ school: otherSchoolId, name: "ม.5/4", terms: [pastTerm], archived: true });
    });

    afterAll(async () => {
        await prisma.academicYear
            .update({ where: { id: currentTerm.id }, data: { isCurrent: false } })
            .catch(() => {});
        await cleanupAll();
    });

    it("returns only the caller school's archived names, sorted", async () => {
        mockSession(USERS.schoolAdmin);

        const result = await getArchivedSchoolClassNames();

        expect(result).toEqual({ status: "success", data: ["ม.5/1", "ม.5/2"] });
    });

    it("is forbidden for a role that cannot manage classes", async () => {
        mockSession(USERS.classTeacher);

        const result = await getArchivedSchoolClassNames();

        expect(result.status).toBe("forbidden");
        expect("data" in result).toBe(false);
    });

    it("reports archived for a class with past-term data", async () => {
        mockSession(USERS.schoolAdmin);
        const classId = await createClass({
            school: schoolId,
            name: "ม.6/1",
            terms: [pastTerm, currentTerm],
        });

        const result = await removeSchoolClass(classId);

        expect(result.success).toBe(true);
        expect(result.outcome).toBe("archived");
        const archived = await getArchivedSchoolClassNames();
        expect(archived.status === "success" && archived.data).toContain("ม.6/1");
    });

    it("reports deleted for a class with only a current-term row", async () => {
        mockSession(USERS.schoolAdmin);
        const classId = await createClass({
            school: schoolId,
            name: "ม.6/2",
            terms: [currentTerm],
        });

        const result = await removeSchoolClass(classId);

        expect(result.success).toBe(true);
        expect(result.outcome).toBe("deleted");
        expect(await prisma.schoolClass.count({ where: { id: classId } })).toBe(0);
    });
});
