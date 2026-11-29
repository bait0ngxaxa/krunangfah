const { createRequire } = require("node:module");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { baselineOutput } = require("./config.cjs");
const output = baselineOutput();
const repoRequire = createRequire(resolve("package.json"));
const { PrismaClient } = repoRequire("@prisma/client");
const { hash } = repoRequire("bcryptjs");
const Excel = repoRequire("exceljs");

const target = new URL(process.env.DATABASE_URL);
if (target.protocol !== "postgresql:" || target.hostname !== "127.0.0.1" ||
    target.username !== "mobile_baseline" || target.search || target.hash || target.pathname !== "/krunangfah_mobile_baseline" ||
    process.env.DIRECT_URL !== process.env.DATABASE_URL || !process.env.MOBILE_BASELINE_PASSWORD) {
    throw new Error("Use the disposable loopback mobile baseline database and a fixture password.");
}

const db = new PrismaClient();
const studentId = "mobilebaseline00000000001";

async function writeWorkbook() {
    const source = readFileSync("components/student/import/ExcelUploader.tsx", "utf8");
    const columns = ["REQUIRED_COLUMNS", "TEMPLATE_COLUMNS"].flatMap((key) =>
        [...source.split("const " + key + " = [")[1].split("] as const;")[0].matchAll(/"([^"]+)"/g)].map((match) => match[1]));
    const workbook = new Excel.Workbook();
    const sheet = workbook.addWorksheet("Form Responses 1");
    sheet.addRow(columns);
    sheet.addRow(["MOB-004", "", "สังเคราะห์สี่", "เพื่อทดสอบ", "ชาย", "13", "ม.1/1", ...Array(9).fill("ไม่มีเลย"), "ไม่ใช่", "ไม่ใช่"]);
    await workbook.xlsx.writeFile(resolve(output, "synthetic-import.xlsx"));
}

async function main() {
    if (await db.school.count() !== 0 || await db.user.count() !== 1) {
        throw new Error("Use a fresh disposable database with only the system fixture seeded.");
    }
    await db.user.findUniqueOrThrow({ where: { email: "system@example.invalid", role: "system_admin" } });
    const password = await hash(process.env.MOBILE_BASELINE_PASSWORD, 12);
    const term = await db.academicYear.findFirstOrThrow({ where: { isCurrent: true } });
    const school = await db.school.create({ data: { name: "โรงเรียนตัวอย่างสำหรับทดสอบ", province: "กรุงเทพมหานคร" } });
    const className = "ม.1/1";
    await db.schoolClass.create({
        data: {
            name: className, schoolId: school.id, expectedStudentCount: 4,
            terms: { create: { academicYearId: term.id, expectedStudentCount: 4 } }
        }
    });
    for (const [alias, role, isPrimary, advisoryClass] of [
        ["teacher", "class_teacher", false, className],
        ["other", "class_teacher", false, "ม.1/2"],
        ["school", "school_admin", true, className],
        ["secondary", "school_admin", false, className],
        ["onboarding", "class_teacher", false, null],
    ]) {
        await db.user.create({ data: {
            name: "บัญชีตัวอย่าง " + alias, email: alias + "@example.invalid",
            password, role, isPrimary, schoolId: school.id,
            onboardingStatus: advisoryClass ? "COMPLETED" : "PROFILE_REQUIRED",
            ...(advisoryClass ? { teacher: { create: {
                firstName: "ครูตัวอย่าง", lastName: alias, age: 30, advisoryClass,
                schoolRole: "ครูประจำชั้น", projectRole: "care"
            } } } : {})
        } });
    }
    const teacher = await db.user.findUniqueOrThrow({ where: { email: "teacher@example.invalid" } });
    for (const [id, studentCode, firstName, riskLevel, values] of [
        [studentId, "MOB-001", "สังเคราะห์หนึ่ง", "yellow", [2, 2, 2, 1, 1, 1, 1, 1, 1]],
        ["mobilebaseline00000000002", "MOB-002", "สังเคราะห์สอง", "red", [3, 3, 3, 3, 3, 3, 2, 1, 1]],
        ["mobilebaseline00000000003", "MOB-003", "สังเคราะห์สาม", null, []],
    ]) {
        await db.student.create({ data: {
            id, studentId: studentCode, firstName, lastName: "เพื่อทดสอบ", class: className,
            schoolId: school.id, age: 13,
        } });
        if (!riskLevel) continue;
        await db.phqResult.create({ data: {
            studentId: id, academicYearId: term.id, importedById: teacher.id, className,
            riskLevel, totalScore: values.reduce((sum, value) => sum + value, 0),
            q1: values[0], q2: values[1], q3: values[2], q4: values[3], q5: values[4],
            q6: values[5], q7: values[6], q8: values[7], q9: values[8],
        } });
    }
    await writeWorkbook();
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
}).finally(() => db.$disconnect());
