import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { parseCliOptions, runStorageAuditCli, USAGE } from "@/lib/services/storage-audit/cli";
import { categorizeJobError } from "@/lib/services/storage-audit/database";
import { toSafeErrorCode } from "@/lib/services/storage-audit/error-code";

const root = mkdtempSync(join(tmpdir(), "krunangfah-audit-cli-"));
writeFileSync(join(root, "package.json"), '{"name":"krunangfah"}');
afterAll(() => rm(root, { recursive: true, force: true }));

function createEnvironment(workingDirectory = root) {
    const output: string[] = [];
    const diagnostics: string[] = [];
    const client = {
        $transaction: vi.fn().mockRejectedValue(
            Object.assign(new Error("Can't reach postgresql://admin:secret@db.internal"), { code: "P1001" }),
        ),
        $disconnect: vi.fn().mockResolvedValue(undefined),
    };
    return {
        output, diagnostics, client,
        environment: {
            workingDirectory,
            createClient: vi.fn(() => client as never),
            writeOutput: (text: string) => void output.push(text),
            writeDiagnostic: (text: string) => void diagnostics.push(text),
        },
    };
}

describe("storage audit arguments", () => {
    it("uses the documented defaults", () => {
        expect(parseCliOptions([])).toEqual({
            json: false, verbose: false, help: false, sampleLimit: 50, graceHours: 24, overdueHours: 24,
        });
    });

    it("reads every option", () => {
        expect(parseCliOptions([
            "--json", "--verbose", "--limit", "5", "--grace-hours=48", "--overdue-hours", "12",
        ])).toEqual({
            json: true, verbose: true, help: false, sampleLimit: 5, graceHours: 48, overdueHours: 12,
        });
    });

    it.each([
        ["--limit", "0"], ["--limit", "1001"], ["--limit", "-5"], ["--limit", "1.5"], ["--limit", "Infinity"],
        ["--limit", "NaN"], ["--limit", ""], ["--limit"], ["--limit", "1e3"], ["--limit", "0x10"],
        ["--grace-hours", "0"], ["--grace-hours", "8761"], ["--overdue-hours", "99999999999999999999"],
        ["--fix"], ["--repair"], ["--delete"], ["--purge"], ["--apply"], ["--retry"], ["--force"],
        ["--root", "/etc"], ["/etc"], ["--json=yes"],
    ])("refuses %j %j before opening the database", async (...args) => {
        const { environment, output, diagnostics } = createEnvironment();
        expect(await runStorageAuditCli(args, environment)).toBe(3);
        expect(environment.createClient).not.toHaveBeenCalled();
        expect(output).toEqual([]);
        expect(diagnostics.join()).toContain("--help");
    });

    it("prints help without opening the database", async () => {
        const { environment, output } = createEnvironment();
        expect(await runStorageAuditCli(["--help"], environment)).toBe(0);
        expect(output).toEqual([USAGE]);
        expect(environment.createClient).not.toHaveBeenCalled();
    });
});

describe("storage audit failures", () => {
    it("refuses a directory that is not the application root", async () => {
        const { environment, output } = createEnvironment(tmpdir());
        expect(await runStorageAuditCli([], environment)).toBe(3);
        expect(environment.createClient).not.toHaveBeenCalled();
        expect(output).toEqual([]);
    });

    it("reports an unavailable database as incomplete, without its address, and disconnects", async () => {
        const { environment, output, diagnostics, client } = createEnvironment();
        expect(await runStorageAuditCli(["--json"], environment)).toBe(3);
        expect(JSON.parse(output.join(""))).toMatchObject({
            status: "error", complete: false, findingSeverity: "ok", databaseTime: null, outbox: null,
        });
        expect(JSON.parse(output.join("")).failures).toContainEqual({ phase: "database", code: "P1001" });
        expect(`${output.join()}${diagnostics.join()}`).not.toMatch(/secret|db\.internal/);
        expect(client.$disconnect).toHaveBeenCalledOnce();
    });

    it("returns an error when the output cannot be written, and still disconnects", async () => {
        const { environment, client } = createEnvironment();
        environment.writeOutput = () => { throw new Error("/srv/secret"); };
        expect(await runStorageAuditCli([], environment)).toBe(3);
        expect(client.$disconnect).toHaveBeenCalledOnce();
    });
});

describe("sanitized errors", () => {
    it.each([
        [null, null],
        ["EACCES: permission denied, unlink '/srv/krunangfah/.data/uploads/a.png'", "EACCES"],
        ["Unsupported file URL", "UNSUPPORTED_URL"],
        ["something about /srv/private", "OTHER"],
    ])("reduces the stored job error %j to %j", (stored, expected) => {
        expect(categorizeJobError(stored)).toBe(expected);
    });

    it.each([
        [Object.assign(new Error("/srv/x"), { code: "EIO" }), "EIO"],
        [Object.assign(new Error("x"), { errorCode: "P1000" }), "P1000"],
        [Object.assign(new Error("x"), { code: "/srv/secret path" }), "UNKNOWN"],
        [new Error("postgresql://secret"), "UNKNOWN"],
        ["text", "UNKNOWN"],
    ])("keeps only a code from error %#", (error, expected) => {
        expect(toSafeErrorCode(error)).toBe(expected);
    });
});
