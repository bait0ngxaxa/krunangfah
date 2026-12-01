import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { cleanupAll } from "./helpers/cleanup";
import { createTestSchool, createTestStudent } from "./helpers/seed";

describe("Student identifier contract", () => {
    afterAll(() => cleanupAll());

    it("accepts both current formats and preserves nullable IDs and existing uniqueness rules", async () => {
        const school = await createTestSchool();
        const otherSchool = await createTestSchool();
        const studentCode = "identifier-constraint";
        const current = await createTestStudent(school.id, { studentId: studentCode });
        const duplicate = await createTestStudent(otherSchool.id, { studentId: studentCode });
        const unassigned = await createTestStudent(school.id, { studentId: "identifier-unassigned" });
        const conventional = await createTestStudent(school.id, { studentId: "identifier-national" });
        const currentId = "G011000001234";
        await expect(prisma.student.update({ where: { id: current.id }, data: { nationalId: currentId } }))
            .resolves.toMatchObject({ nationalId: currentId });
        await expect(prisma.student.update({ where: { id: conventional.id }, data: { nationalId: "0900000001234" } }))
            .resolves.toMatchObject({ nationalId: "0900000001234" });

        await expect(prisma.student.update({ where: { id: duplicate.id }, data: { nationalId: currentId } }))
            .rejects.toMatchObject({ code: "P2002" });
        await expect(prisma.student.update({ where: { id: unassigned.id }, data: { studentId: studentCode } }))
            .rejects.toMatchObject({ code: "P2002" });
        await expect(prisma.student.findMany({ where: { id: { in: [duplicate.id, unassigned.id] } } }))
            .resolves.toEqual(expect.arrayContaining([duplicate, unassigned]));
    });

    it("rejects legacy and malformed INSERTs and UPDATEs without changing existing rows", async () => {
        const school = await createTestSchool();
        const student = await createTestStudent(school.id, { studentId: "identifier-unchanged" });
        const stored = await prisma.student.update({ where: { id: student.id }, data: { nationalId: "G021000001234" } });
        const studentId = "identifier-rejected";
        try {
            for (const nationalId of ["G9210000012345", "G92100001234", "g921000001234", "A921000001234", "123"]) {
                const insert = prisma.student.create({ data: {
                    studentId, schoolId: school.id, firstName: "Synthetic", lastName: "Rejected", class: "1", nationalId,
                } });
                const update = prisma.student.update({ where: { id: student.id }, data: { nationalId } });
                for (const write of [insert, update]) {
                    if (nationalId.length > 13) await expect(write).rejects.toMatchObject({ code: "P2000" });
                    else await expect(write).rejects.toThrow("students_national_id_format_check");
                }
            }
            await expect(prisma.student.count({ where: { schoolId: school.id } })).resolves.toBe(1);
            await expect(prisma.student.findUniqueOrThrow({ where: { id: student.id } })).resolves.toEqual(stored);
        } finally {
            await prisma.student.deleteMany({ where: { schoolId: school.id, studentId } });
        }
    });
});
