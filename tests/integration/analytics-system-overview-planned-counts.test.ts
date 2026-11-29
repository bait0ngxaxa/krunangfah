/**
 * Integration Test: the system overview keeps "set a count lower than
 * screened" apart from "never set a count".
 *
 * Fixture (synthetic term 2794/1, used by no other suite), class ม.1/1 in
 * each school:
 * - OVER: planned 10, screened 12 → set too low.
 * - NO_ROWS: screened 3, no term row → never set.
 * - ZERO_ROWS: term row of 0 (as lifecycle copies the SchoolClass default),
 *   screened 4 → never set.
 * - NORMAL: planned 20, screened 18 → neither.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AcademicYear } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { fetchSystemAnalyticsOverview } from "@/lib/actions/analytics/system-overview";
import { createTestAcademicYear, createTestSchool } from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";

const YEAR = 2794;
const CLASS_NAME = "ม.1/1";
const SCORES_GREEN = { q1: 1, q2: 1, q3: 0, q4: 0, q5: 0, q6: 0, q7: 0, q8: 0, q9: 0 } as const;

const schoolIds: string[] = [];
let term: AcademicYear;

async function createScreenedStudents(
    schoolId: string,
    prefix: string,
    count: number,
): Promise<void> {
    const students = await prisma.student.createManyAndReturn({
        data: Array.from({ length: count }, (_, index) => ({
            schoolId,
            studentId: `${prefix}-${String(index + 1).padStart(3, "0")}`,
            firstName: "สังเคราะห์",
            lastName: "จำนวนที่ตั้ง",
            class: CLASS_NAME,
        })),
        select: { id: true },
    });
    await prisma.phqResult.createMany({
        data: students.map((student) => ({
            studentId: student.id,
            academicYearId: term.id,
            assessmentRound: 1,
            className: CLASS_NAME,
            ...SCORES_GREEN,
            totalScore: 2,
            riskLevel: "green" as const,
        })),
    });
}

async function planClass(schoolId: string, expected: number): Promise<void> {
    const schoolClass = await prisma.schoolClass.create({
        data: { schoolId, name: CLASS_NAME, expectedStudentCount: expected },
    });
    await prisma.schoolClassTerm.create({
        data: {
            schoolClassId: schoolClass.id,
            academicYearId: term.id,
            expectedStudentCount: expected,
        },
    });
}

async function createSchool(label: string): Promise<string> {
    const school = await createTestSchool({ name: `โรงเรียนสังเคราะห์จำนวน ${label}` });
    schoolIds.push(school.id);
    return school.id;
}

describe("Integration: system overview planned-count notes", () => {
    beforeAll(async () => {
        term = await createTestAcademicYear({ year: YEAR, semester: 1 });
        const over = await createSchool("เกิน");
        const noRows = await createSchool("ไม่มีแถว");
        const zeroRows = await createSchool("ศูนย์");
        const normal = await createSchool("ปกติ");

        await planClass(over, 10);
        await planClass(zeroRows, 0);
        await planClass(normal, 20);
        await createScreenedStudents(over, "PCO", 12);
        await createScreenedStudents(noRows, "PCN", 3);
        await createScreenedStudents(zeroRows, "PCZ", 4);
        await createScreenedStudents(normal, "PCR", 18);
    });

    afterAll(async () => {
        await prisma.student.deleteMany({ where: { schoolId: { in: schoolIds } } });
        await prisma.schoolClass.deleteMany({ where: { schoolId: { in: schoolIds } } });
        await cleanupAll();
    });

    it("counts one school set too low and two that never set a count", async () => {
        const overview = await fetchSystemAnalyticsOverview(YEAR, 1);

        expect(overview).toMatchObject({
            totalStudents: 30,
            studentsWithAssessment: 37,
            // min(12, 10) + min(18, 20) = 28 of 30 planned.
            screeningCoveragePercent: 93,
            schoolsWithCountMismatch: 1,
            schoolsWithoutPlannedCounts: 2,
        });
    });
});
