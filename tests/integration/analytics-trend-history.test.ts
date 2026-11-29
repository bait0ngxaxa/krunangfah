/**
 * Integration Test: the cross-term risk trend (history view).
 *
 * Fixture: synthetic years 2795–2797, both semesters (six terms, used by no
 * other suite); 2/2797 is made the current term. One school:
 * - A (active, now ม.1/1): 1/2795 green; 2/2797 yellow (round 1), red (round 2).
 * - B (transferred, last ม.1/1): 1/2796 orange; 2/2797 green.
 * - C (active, now ม.2/1, was ม.1/1 in 2/2795): 2/2795 blue; 2/2797 blue.
 * 2/2796 and 1/2797 have no results.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AcademicYear, RiskLevel } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { fetchTrendHistory } from "@/lib/actions/analytics/trend-history-queries";
import type { TrendHistoryPoint } from "@/lib/actions/analytics/types";
import { createTestAcademicYear, createTestSchool } from "./helpers/seed";
import { cleanupAll } from "./helpers/cleanup";

const YEARS = [2795, 2796, 2797] as const;
const LATEST_YEAR = 2797;
const SCORES = { q1: 1, q2: 1, q3: 0, q4: 0, q5: 0, q6: 0, q7: 0, q8: 0, q9: 0 } as const;

let schoolId = "";
const terms = new Map<string, AcademicYear>();

function termOf(semester: number, year: number): AcademicYear {
    const term = terms.get(`${semester}/${year}`);
    if (!term) throw new Error(`missing synthetic term ${semester}/${year}`);
    return term;
}

async function createStudent(
    studentId: string,
    className: string,
    status: "ACTIVE" | "TRANSFERRED" = "ACTIVE",
): Promise<string> {
    const student = await prisma.student.create({
        data: {
            schoolId,
            studentId,
            firstName: "สังเคราะห์",
            lastName: "แนวโน้ม",
            class: className,
            status,
            ...(status === "ACTIVE" ? {} : { statusChangedAt: new Date(), leftAt: new Date() }),
        },
        select: { id: true },
    });
    return student.id;
}

async function screen(
    studentId: string,
    term: AcademicYear,
    riskLevel: RiskLevel,
    className: string,
    assessmentRound = 1,
): Promise<void> {
    await prisma.phqResult.create({
        data: {
            studentId,
            academicYearId: term.id,
            assessmentRound,
            className,
            ...SCORES,
            totalScore: 2,
            riskLevel,
        },
    });
}

function byPeriod(points: readonly TrendHistoryPoint[]): Record<string, Partial<Record<RiskLevel, number>> | null> {
    return Object.fromEntries(
        points.map((point) => [
            point.period,
            point.n === 0
                ? null
                : Object.fromEntries(
                      Object.entries(point.counts).filter(([, count]) => count > 0),
                  ),
        ]),
    );
}

describe("Integration: risk trend across terms", () => {
    beforeAll(async () => {
        for (const year of YEARS) {
            for (const semester of [1, 2]) {
                terms.set(`${semester}/${year}`, await createTestAcademicYear({ year, semester }));
            }
        }
        await prisma.academicYear.update({
            where: { id: termOf(2, LATEST_YEAR).id },
            data: { isCurrent: true },
        });
        schoolId = (await createTestSchool({ name: "โรงเรียนสังเคราะห์แนวโน้ม" })).id;

        const a = await createStudent("TH-A", "ม.1/1");
        const b = await createStudent("TH-B", "ม.1/1", "TRANSFERRED");
        const c = await createStudent("TH-C", "ม.2/1");
        await screen(a, termOf(1, 2795), "green", "ม.1/1");
        await screen(a, termOf(2, 2797), "yellow", "ม.1/1");
        await screen(a, termOf(2, 2797), "red", "ม.1/1", 2);
        await screen(b, termOf(1, 2796), "orange", "ม.1/1");
        await screen(b, termOf(2, 2797), "green", "ม.1/1");
        await screen(c, termOf(2, 2795), "blue", "ม.1/1");
        await screen(c, termOf(2, 2797), "blue", "ม.2/1");
    });

    afterAll(async () => {
        await prisma.academicYear
            .updateMany({ where: { year: { in: [...YEARS] } }, data: { isCurrent: false } })
            .catch(() => {});
        await prisma.student.deleteMany({ where: { schoolId } });
        await cleanupAll();
    });

    it("shows six terms over three years, oldest first, with gaps kept", async () => {
        const history = await fetchTrendHistory(schoolId, {}, LATEST_YEAR, undefined);

        expect(history?.round).toBe(1);
        expect(history?.points.map((point) => point.period)).toEqual([
            "1/2795", "2/2795", "1/2796", "2/2796", "1/2797", "2/2797",
        ]);
        expect(byPeriod(history?.points ?? [])).toEqual({
            "1/2795": { green: 1 },
            "2/2795": { blue: 1 },
            // B has left since, but was screened then: past terms keep them.
            "1/2796": { orange: 1 },
            "2/2796": null,
            "1/2797": null,
            // The current term keeps the current population rule: B is out.
            "2/2797": { yellow: 1, blue: 1 },
        });
        const current = history?.points.at(-1);
        expect(current?.n).toBe(2);
        expect(current?.yellow).toBe(50);
        expect(history?.points[3]?.yellow).toBeNull();
    });

    it("filters an admin's class by the room in each term", async () => {
        const history = await fetchTrendHistory(
            schoolId,
            { classFilter: "ม.1/1" },
            LATEST_YEAR,
            undefined,
        );

        expect(byPeriod(history?.points ?? [])).toMatchObject({
            // C sat in ม.1/1 that term, so counts there.
            "2/2795": { blue: 1 },
            "2/2797": { yellow: 1 },
        });
    });

    it("keeps a class teacher's scope on the current class", async () => {
        const history = await fetchTrendHistory(
            schoolId,
            { scopeClass: "ม.1/1" },
            LATEST_YEAR,
            undefined,
        );

        expect(byPeriod(history?.points ?? [])).toEqual({
            "1/2795": { green: 1 },
            "2/2795": null,
            "1/2796": { orange: 1 },
            "2/2796": null,
            "1/2797": null,
            "2/2797": { yellow: 1 },
        });
    });

    it("uses round 2 when the round filter selects it", async () => {
        const history = await fetchTrendHistory(schoolId, {}, LATEST_YEAR, 2);

        expect(history?.round).toBe(2);
        expect(byPeriod(history?.points ?? [])).toEqual({
            "1/2795": null,
            "2/2795": null,
            "1/2796": null,
            "2/2796": null,
            "1/2797": null,
            "2/2797": { red: 1 },
        });
    });

    it("ends the window at the latest term of the selected year", async () => {
        const history = await fetchTrendHistory(schoolId, {}, 2796, undefined);

        expect(history?.points.at(-1)?.period).toBe("2/2796");
        expect(history?.points.slice(-4).map((point) => point.period)).toEqual([
            "1/2795", "2/2795", "1/2796", "2/2796",
        ]);
    });
});
