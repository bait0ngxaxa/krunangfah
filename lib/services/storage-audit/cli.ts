import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { PrismaClient } from "@prisma/client";
import { createStorageAuditDatabase } from "./database";
import { toSafeErrorCode } from "./error-code";
import { runStorageAudit } from "./index";
import { EXIT_CODES } from "./report";
import { formatStorageAuditReport } from "./report-text";
import type { StorageAuditOptions } from "./types";

const APPLICATION_NAME = "krunangfah";
const MAX_HOURS = 24 * 365;
const MAX_SAMPLE_LIMIT = 1_000;

export const USAGE = [
    "ตรวจความสอดคล้องระหว่างฐานข้อมูลกับไฟล์อัปโหลด โดยไม่แก้ไขข้อมูลใด ๆ",
    "",
    "การใช้งาน:",
    "  npm run audit:storage",
    "  npm run audit:storage -- --verbose",
    "  npm run --silent audit:storage -- --json",
    "",
    "ตัวเลือก:",
    "  --json                 แสดงผลเป็น JSON บน stdout เท่านั้น",
    "  --verbose              แสดงตัวอย่างรายการที่พบ (ค่าเริ่มต้นแสดงเฉพาะจำนวน)",
    `  --limit <number>       จำนวนตัวอย่างสูงสุดต่อประเภท 1-${MAX_SAMPLE_LIMIT} (ค่าเริ่มต้น 50)`,
    `  --grace-hours <number> ช่วงผ่อนผันของไฟล์ที่ไม่มีแถวอ้างอิง 1-${MAX_HOURS} (ค่าเริ่มต้น 24)`,
    `  --overdue-hours <number> งานลบที่เลยเวลานานกว่านี้ถือว่าเกินกำหนด 1-${MAX_HOURS} (ค่าเริ่มต้น 24)`,
    "  --help                 แสดงข้อความนี้",
    "",
    "Exit code: 0 ปกติ, 1 ควรตรวจสอบ, 2 วิกฤต, 3 ตรวจไม่ครบหรือคำสั่งไม่ถูกต้อง",
].join("\n");

export class InvalidArgumentError extends Error {}

export interface CliOptions extends StorageAuditOptions {
    json: boolean;
    help: boolean;
}

function parseWholeNumber(name: string, value: string, max: number): number {
    const parsed = /^\d{1,6}$/.test(value) ? Number(value) : Number.NaN;
    if (!(parsed >= 1 && parsed <= max)) {
        throw new InvalidArgumentError(`--${name} ต้องเป็นจำนวนเต็ม 1 ถึง ${max}`);
    }
    return parsed;
}

function readArguments(args: readonly string[]) {
    try {
        return parseArgs({
            args: [...args],
            strict: true,
            allowPositionals: false,
            options: {
                json: { type: "boolean", default: false },
                verbose: { type: "boolean", default: false },
                help: { type: "boolean", default: false },
                limit: { type: "string", default: "50" },
                "grace-hours": { type: "string", default: "24" },
                "overdue-hours": { type: "string", default: "24" },
            },
        }).values;
    } catch (error) {
        throw new InvalidArgumentError(error instanceof Error ? error.message : "Invalid arguments");
    }
}

export function parseCliOptions(args: readonly string[]): CliOptions {
    const values = readArguments(args);
    return {
        json: values.json,
        verbose: values.verbose,
        help: values.help,
        sampleLimit: parseWholeNumber("limit", values.limit, MAX_SAMPLE_LIMIT),
        graceHours: parseWholeNumber("grace-hours", values["grace-hours"], MAX_HOURS),
        overdueHours: parseWholeNumber("overdue-hours", values["overdue-hours"], MAX_HOURS),
    };
}

/** Storage is resolved from the working directory, so another folder must be refused. */
async function isApplicationRoot(directory: string): Promise<boolean> {
    try {
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed file name in the working directory
        const manifest: unknown = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
        return (
            typeof manifest === "object" &&
            manifest !== null &&
            "name" in manifest &&
            manifest.name === APPLICATION_NAME
        );
    } catch {
        return false;
    }
}

export interface CliEnvironment {
    workingDirectory: string;
    /** Called only once the arguments and the working directory are valid. */
    createClient: () => Pick<PrismaClient, "$transaction" | "$disconnect">;
    writeOutput: (text: string) => void;
    writeDiagnostic: (text: string) => void;
}

async function auditWith(
    { json, help: _help, ...options }: CliOptions,
    environment: CliEnvironment,
): Promise<number> {
    const client = environment.createClient();
    try {
        const report = await runStorageAudit({
            appRoot: environment.workingDirectory,
            options,
            database: createStorageAuditDatabase(client),
        });
        for (const { phase, code } of report.failures) {
            environment.writeDiagnostic(`ตรวจไม่สำเร็จ: ${phase} (${code})`);
        }
        environment.writeOutput(
            json ? JSON.stringify(report, null, 2) : formatStorageAuditReport(report),
        );
        return EXIT_CODES[report.status];
    } finally {
        await client.$disconnect();
    }
}

/** Runs the command and returns its exit code. It never throws. */
export async function runStorageAuditCli(
    args: readonly string[],
    environment: CliEnvironment,
): Promise<number> {
    try {
        const options = parseCliOptions(args);
        if (options.help) {
            environment.writeOutput(USAGE);
            return EXIT_CODES.ok;
        }
        if (!(await isApplicationRoot(environment.workingDirectory))) {
            environment.writeDiagnostic("ต้องรันคำสั่งนี้จาก root ของ repository krunangfah");
            return EXIT_CODES.error;
        }
        return await auditWith(options, environment);
    } catch (error) {
        environment.writeDiagnostic(
            error instanceof InvalidArgumentError
                ? `${error.message}\nใช้ --help เพื่อดูวิธีใช้`
                : `การตรวจล้มเหลว (${toSafeErrorCode(error)})`,
        );
        return EXIT_CODES.error;
    }
}
