import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { cleanupAll } from "./helpers/cleanup";
import { createTestSchool, createTestStudent } from "./helpers/seed";

describe("Student identifier expand constraint", () => {
    afterAll(() => cleanupAll());

    it("preserves both identifier formats, nullable IDs and existing uniqueness rules", async () => {
        const school = await createTestSchool();
        const otherSchool = await createTestSchool();
        const studentCode = "identifier-constraint";
        const current = await createTestStudent(school.id, { studentId: studentCode });
        const duplicate = await createTestStudent(otherSchool.id, { studentId: studentCode });
        const legacy = await createTestStudent(school.id, { studentId: "identifier-legacy" });
        const conventional = await createTestStudent(school.id, { studentId: "identifier-national" });
        const currentId = "G911000001234";
        const legacyId = "G9110000012345";

        await prisma.student.update({ where: { id: current.id }, data: { nationalId: currentId } });
        await prisma.student.update({ where: { id: legacy.id }, data: { nationalId: legacyId } });
        await prisma.student.update({ where: { id: conventional.id }, data: { nationalId: "0900000001234" } });
        await expect(prisma.student.update({ where: { id: legacy.id }, data: { age: 14 } }))
            .resolves.toMatchObject({ nationalId: legacyId });

        await expect(prisma.student.update({ where: { id: duplicate.id }, data: { nationalId: currentId } }))
            .rejects.toMatchObject({ code: "P2002" });
        await expect(prisma.student.update({ where: { id: legacy.id }, data: { studentId: studentCode } }))
            .rejects.toMatchObject({ code: "P2002" });
        for (const nationalId of ["G90000000123", "g900000001234", "A900000001234", "123"]) {
            await expect(prisma.student.update({ where: { id: duplicate.id }, data: { nationalId } }))
                .rejects.toThrow("students_national_id_format_check");
        }
        await expect(prisma.student.findUniqueOrThrow({ where: { id: duplicate.id } }))
            .resolves.toMatchObject({ nationalId: null });
    });
});
