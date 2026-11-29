/**
 * Integration Test: the system overview keeps "set a count lower than
 * screened" apart from "has screened classes without a planned count".
 *
 * Fixture (synthetic terms 2794/1 and 2794/2, used by no other suite):
 * TERM (2794/1), class ม.1/1 unless noted:
 * - OVER: planned 10, screened 12 → set too low.
 * - NO_ROWS: screened 3, no term row → not set.
 * - ZERO_ROWS: term row of 0 (as lifecycle copies the SchoolClass default),
 *   screened 4 → not set.
 * - NORMAL: planned 20, screened 18 → neither.
 * - PARTIAL: ม.1/1 planned 15, screened 15; ม.1/2 screened 5, no row → not set.
 * BOTH_TERM (2794/2), school BOTH only:
 * - ม.1/1 planned 10, screened 12; ม.1/2 screened 2, no row → both counts.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AcademicYear } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { fetchSystemAnalyticsOverview } from "@/lib/actions/analytics/system-overview";
import { createTestAcademicYear, createTestSchool } from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";

const YEAR = 2794;
const SCORES_GREEN = { q1: 1, q2: 1, q3: 0, q4: 0, q5: 0, q6: 0, q7: 0, q8: 0, q9: 0 } as const;

const schoolIds: string[] = [];
let term: AcademicYear;
let bothTerm: AcademicYear;

interface ScreenedGroup {
    schoolId: string;
    prefix: string;
    className: string;
    count: number;
    termId: string;
}

async function createScreenedStudents(group: ScreenedGroup): Promise<void> {
    const students = await prisma.student.createManyAndReturn({
        data: Array.from({ length: group.count }, (_, index) => ({
            schoolId: group.schoolId,
            studentId: `${group.prefix}-${String(index + 1).padStart(3, "0")}`,
            firstName: "สังเคราะห์",
            lastName: "จำนวนที่ตั้ง",
            class: group.className,
        })),
        select: { id: true },
    });
    await prisma.phqResult.createMany({
        data: students.map((student) => ({
            studentId: student.id,
            academicYearId: group.termId,
            assessmentRound: 1,
            className: group.className,
            ...SCORES_GREEN,
            totalScore: 2,
            riskLevel: "green" as const,
        })),
    });
}

async function planClass(
    schoolId: string,
    expected: number,
    termId: string,
    className = "ม.1/1",
): Promise<void> {
    const schoolClass = await prisma.schoolClass.create({
        data: { schoolId, name: className, expectedStudentCount: expected },
    });
    await prisma.schoolClassTerm.create({
        data: {
            schoolClassId: schoolClass.id,
            academicYearId: termId,
            expectedStudentCount: expected,
        },
    });
}

async function createSchool(label: string): Promise<string> {
    const school = await createTestSchool({ name: `โรงเรียนสังเคราะห์จำนวน ${label}` });
    schoolIds.push(school.id);
    return school.id;
}

function screened(
    schoolId: string,
    prefix: string,
    count: number,
    options: { termId?: string; className?: string } = {},
): Promise<void> {
    return createScreenedStudents({
        schoolId,
        prefix,
        count,
        className: options.className ?? "ม.1/1",
        termId: options.termId ?? term.id,
    });
}

describe("Integration: system overview planned-count notes", () => {
    beforeAll(async () => {
        term = await createTestAcademicYear({ year: YEAR, semester: 1 });
        bothTerm = await createTestAcademicYear({ year: YEAR, semester: 2 });
        const over = await createSchool("เกิน");
        const noRows = await createSchool("ไม่มีแถว");
        const zeroRows = await createSchool("ศูนย์");
        const normal = await createSchool("ปกติ");
        const partial = await createSchool("บางห้อง");
        const both = await createSchool("เกินและบางห้อง");

        await planClass(over, 10, term.id);
        await planClass(zeroRows, 0, term.id);
        await planClass(normal, 20, term.id);
        await planClass(partial, 15, term.id);
        await screened(over, "PCO", 12);
        await screened(noRows, "PCN", 3);
        await screened(zeroRows, "PCZ", 4);
        await screened(normal, "PCR", 18);
        await screened(partial, "PCP", 15);
        await screened(partial, "PCQ", 5, { className: "ม.1/2" });

        await planClass(both, 10, bothTerm.id);
        await screened(both, "PCB", 12, { termId: bothTerm.id });
        await screened(both, "PCC", 2, { termId: bothTerm.id, className: "ม.1/2" });
    });

    afterAll(async () => {
        await prisma.student.deleteMany({ where: { schoolId: { in: schoolIds } } });
        await prisma.schoolClass.deleteMany({ where: { schoolId: { in: schoolIds } } });
        await cleanupAll();
    });

    it("counts one school set too low and three with screened unplanned classes", async () => {
        const overview = await fetchSystemAnalyticsOverview(YEAR, 1);

        expect(overview).toMatchObject({
            totalStudents: 45,
            studentsWithAssessment: 57,
            // min(12, 10) + min(18, 20) + min(15, 15) = 43 of 45 planned.
            screeningCoveragePercent: 96,
            schoolsWithCountMismatch: 1,
            schoolsWithoutPlannedCounts: 3,
        });
    });

    it("counts a school that is over-counted and partly planned in both", async () => {
        const overview = await fetchSystemAnalyticsOverview(YEAR, 2);

        expect(overview).toMatchObject({
            totalStudents: 10,
            studentsWithAssessment: 14,
            screeningCoveragePercent: 100,
            schoolsWithCountMismatch: 1,
            schoolsWithoutPlannedCounts: 1,
        });
    });
});
