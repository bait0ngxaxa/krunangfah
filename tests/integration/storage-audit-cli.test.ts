import { spawn } from "node:child_process";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { removeSandbox, sandboxRoot } from "./helpers/upload-fixture";
import {
    addJob, addWorksheet, captureState, clearStorage, newUrl, prepareStorage, putFile, sampleName,
} from "./helpers/storage-audit-fixture";

const repository = process.env.KRUNANGFAH_INTEGRATION_PROJECT_ROOT ?? "";
interface CliResult { exitCode: number | null; stdout: string; stderr: string }

/** Runs the real script against the disposable database and the temporary storage. */
function runCli(args: string[], databaseUrl = process.env.TEST_DATABASE_URL ?? ""): Promise<CliResult> {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [
            join(repository, "node_modules", "tsx", "dist", "cli.mjs"),
            "--tsconfig", join(repository, "tsconfig.json"),
            join(repository, "scripts", "audit-storage.ts"), ...args,
        ], {
            cwd: sandboxRoot,
            env: { ...process.env, DATABASE_URL: databaseUrl, DIRECT_URL: databaseUrl },
        });
        let stdout = "";
        let stderr = "";
        child.stdout.setEncoding("utf8").on("data", (text: string) => { stdout += text; });
        child.stderr.setEncoding("utf8").on("data", (text: string) => { stderr += text; });
        child.on("error", reject);
        child.on("close", (exitCode) => resolve({ exitCode, stdout, stderr }));
    });
}

beforeAll(() => writeFile(join(sandboxRoot, "package.json"), '{"name":"krunangfah"}'));
beforeEach(prepareStorage);
afterEach(clearStorage);
afterAll(removeSandbox);

it("exits 0 and prints a Thai summary for healthy storage", { timeout: 60_000 }, async () => {
    await putFile((await addWorksheet()).fileUrl);
    const before = await captureState();
    const { exitCode, stdout, stderr } = await runCli([]);
    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: "" });
    expect(stdout).toContain("สรุป: ปกติ (OK)");
    expect(stdout).toContain("ไม่พบความผิดปกติ");
    expect(stdout).not.toContain("\uFFFD");
    expect(await captureState()).toEqual(before);
});

it("exits 1 for orphan candidates and names them only with --verbose", { timeout: 60_000 }, async () => {
    const names = [await putFile(newUrl("worksheets")), await putFile(newUrl("worksheets"))].map(sampleName).sort();
    const [plain, verbose] = await Promise.all([runCli([]), runCli(["--verbose", "--limit", "1"])]);
    expect([plain.exitCode, verbose.exitCode]).toEqual([1, 1]);
    expect(plain.stdout).toContain("ไฟล์ที่อาจไม่มีเจ้าของ: 2");
    expect(plain.stdout).not.toContain(names[0]);
    expect(verbose.stdout).toContain(names[0]);
    expect(verbose.stdout).not.toContain(names[1]);
    expect(verbose.stdout).toContain("ไม่ได้แสดงอีก 1 รายการ");
});

it("exits 2 with nothing but JSON on stdout for critical findings", { timeout: 60_000 }, async () => {
    const missing = await addWorksheet();
    const conflicted = await addWorksheet();
    await addJob(await putFile(conflicted.fileUrl));
    const { exitCode, stdout, stderr } = await runCli(["--json", "--verbose"]);
    expect({ exitCode, stderr }).toEqual({ exitCode: 2, stderr: "" });
    const report = JSON.parse(stdout);
    expect(report).toMatchObject({
        schemaVersion: 1, status: "critical", complete: true, truncated: false,
        summary: { liveReferences: 2, missingFiles: 1, liveDeletionConflicts: 1 },
        findings: { missingLiveFile: { total: 1, samples: [{ recordId: missing.id }] } },
    });
    expect(new Date(report.startedAt).toISOString()).toBe(report.startedAt);
    // The stored original name is personal data and must never be read or shown.
    expect(stdout).not.toContain("นักเรียนตัวอย่าง");
});

it("exits 3 when the storage, the database or an argument is unusable", { timeout: 60_000 }, async () => {
    const unreachable = "postgresql://operator:private-password@127.0.0.1:1/krunangfah_integration";
    const [noDatabase, badArgument] = await Promise.all([runCli(["--json"], unreachable), runCli(["--json", "--fix"])]);
    expect([noDatabase.exitCode, badArgument.exitCode]).toEqual([3, 3]);
    expect(JSON.parse(noDatabase.stdout)).toMatchObject({ status: "error", complete: false });
    expect(`${noDatabase.stdout}${noDatabase.stderr}`).not.toMatch(/private-password|127\.0\.0\.1/);
    expect(badArgument.stdout).toBe("");
    expect(badArgument.stderr).toContain("--fix");

    await addWorksheet();
    await rm(join(sandboxRoot, ".data"), { recursive: true });
    const [noStorage, noStorageText] = await Promise.all([runCli(["--json"]), runCli([])]);
    expect(noStorageText.exitCode).toBe(3);
    expect(noStorageText.stdout).toContain("ตรวจไม่ครบ (ERROR / INCOMPLETE)");
    expect(noStorageText.stdout).not.toMatch(/ไม่พบความผิดปกติ|ปกติ \(OK\)/);
    expect(noStorage.exitCode).toBe(3);
    expect(JSON.parse(noStorage.stdout)).toMatchObject({ complete: false, summary: { missingFiles: 0, inconclusive: 1 } });
});
