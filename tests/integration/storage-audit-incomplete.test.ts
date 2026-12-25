import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { runStorageAuditCli } from "@/lib/services/storage-audit/cli";
import type { StorageAuditDatabase } from "@/lib/services/storage-audit/database";
import {
    nodeAuditFileSystem, type AuditFileSystem, type EntryObservation,
} from "@/lib/services/storage-audit/file-system";
import { EXIT_CODES } from "@/lib/services/storage-audit/report";
import type { StorageAuditReport } from "@/lib/services/storage-audit/types";
import { pathOf, removeSandbox, sandboxRoot } from "./helpers/upload-fixture";
import {
    addJob, addPhoto, addWorksheet, audit, captureState, clearStorage, database, found, HOUR, newUrl, prepareStorage,
    putFile, retireVisit, uploadsRoot,
} from "./helpers/storage-audit-fixture";

beforeEach(prepareStorage);
afterEach(async () => {
    vi.restoreAllMocks();
    await clearStorage();
});
afterAll(removeSandbox);

type Step = EntryObservation | "actual" | (() => Promise<EntryObservation>);
const inspectActual = nodeAuditFileSystem.inspect;
const MISSING: Step = { kind: "missing" };
const denied = (code = "EACCES"): EntryObservation => ({ kind: "inaccessible", code });
const LINK: Step = { kind: "symbolic-link", size: 0, mtimeMs: 0, identity: "link" };

/** Answers each inspection of a path with its next step, then with what is on disk. */
function scripted(steps: Record<string, Step[]>): AuditFileSystem {
    const remaining = new Map(Object.entries(steps).map(([path, list]) => [path, [...list]]));
    return {
        ...nodeAuditFileSystem,
        inspect: async (path) => {
            const step = remaining.get(path)?.shift() ?? "actual";
            if (step === "actual") return inspectActual(path);
            return typeof step === "function" ? step() : step;
        },
    };
}

function expectIncomplete(report: StorageAuditReport, findingSeverity: StorageAuditReport["findingSeverity"]): void {
    expect(report).toMatchObject({ status: "error", complete: false, findingSeverity });
    expect(EXIT_CODES[report.status]).toBe(3);
}
const UNREADABLE_WORKSHEETS = [{ phase: "files:worksheets", code: "INACCESSIBLE_ENTRIES" }];

describe("a file that cannot be inspected again", () => {
    it.each([
        ["worksheet", addWorksheet, "worksheets", "EACCES"],
        ["worksheet", addWorksheet, "worksheets", "EIO"],
        ["home visit photo", addPhoto, "home-visits", "EACCES"],
    ] as const)("leaves a missing %s inconclusive", async (_name, add, category, code) => {
        const { fileUrl } = await add();
        const report = await audit({ fileSystem: scripted({ [pathOf(fileUrl)]: [MISSING, denied(code)] }) });
        expectIncomplete(report, "ok");
        expect(found(report)).toEqual({});
        expect(report.failures).toEqual([{ phase: `files:${category}`, code: "INACCESSIBLE_ENTRIES" }]);
        expect(report.summary).toMatchObject({
            liveReferences: 1, missingFiles: 0, inconclusive: 1, transientObservations: 0, physicalFiles: 0,
        });
    });

    it("leaves a size mismatch inconclusive and counts its file once", async () => {
        const { fileUrl } = await addWorksheet();
        await putFile(fileUrl, { content: "longer" });
        const report = await audit({ fileSystem: scripted({ [pathOf(fileUrl)]: ["actual", denied()] }) });
        expectIncomplete(report, "ok");
        expect(found(report)).toEqual({});
        expect(report.summary).toMatchObject({ inconclusive: 1, physicalFiles: 1, logicalBytes: 6 });
    });

    it("leaves a non-regular entry inconclusive", async () => {
        const { fileUrl } = await addWorksheet();
        await mkdir(pathOf(fileUrl));
        const report = await audit({ fileSystem: scripted({ [pathOf(fileUrl)]: ["actual", denied()] }) });
        expectIncomplete(report, "warning");
        // Only the separate folder scan still sees the directory.
        expect(found(report)).toEqual({ unexpectedEntry: 1 });
        expect(report.summary.inconclusive).toBe(1);
    });

    it("leaves the photo of a deleted visit inconclusive", async () => {
        const { fileUrl } = await addPhoto();
        await retireVisit();
        const report = await audit({ fileSystem: scripted({ [pathOf(fileUrl)]: [MISSING, denied()] }) });
        expectIncomplete(report, "ok");
        expect(found(report)).toEqual({});
        expect(report.summary).toMatchObject({ retiredReferences: 1, inconclusive: 1 });
    });

    it.each([["second", ["actual", denied()]], ["first and second", [denied(), denied()]]] as [string, Step[]][])(
        "keeps a deletion conflict when the %s inspection fails", async (_name, steps) => {
            const { fileUrl } = await addWorksheet();
            await putFile(fileUrl);
            await addJob(fileUrl);
            const report = await audit({ fileSystem: scripted({ [pathOf(fileUrl)]: steps }) });
            expectIncomplete(report, "critical");
            expect(found(report)).toEqual({ liveDeletionConflict: 1 });
            expect(report.failures).toEqual(UNREADABLE_WORKSHEETS);
            expect(report.summary).toMatchObject({ inconclusive: 1, transientObservations: 0, liveReferences: 1 });
            expect(report.outbox?.unfinished).toBe(1);
        },
    );

    it("keeps the conflict but not the missing file when both were suspected", async () => {
        const { fileUrl } = await addWorksheet();
        await addJob(fileUrl);
        const report = await audit({ fileSystem: scripted({ [pathOf(fileUrl)]: [MISSING, denied()] }) });
        expectIncomplete(report, "critical");
        expect(found(report)).toEqual({ liveDeletionConflict: 1 });
        expect(report.summary).toMatchObject({ missingFiles: 0, inconclusive: 1 });
    });

    it.each([{ verbose: false }, { verbose: true, sampleLimit: 1 }])(
        "keeps confirmed findings and exact totals with %o", async (options) => {
            const lost = [await addWorksheet(), await addWorksheet()];
            const unreadable = [await addWorksheet(), await addWorksheet()];
            const report = await audit({
                ...options,
                fileSystem: scripted(Object.fromEntries(
                    unreadable.map(({ fileUrl }) => [pathOf(fileUrl), [MISSING, denied()]]),
                )),
            });
            expectIncomplete(report, "critical");
            expect(found(report)).toEqual({ missingLiveFile: lost.length });
            expect(report.failures).toEqual(UNREADABLE_WORKSHEETS);
            expect(report.summary).toMatchObject({ liveReferences: 4, missingFiles: 2, inconclusive: 2 });
            expect(report.findings.missingLiveFile.samples).toHaveLength(options.verbose ? 1 : 0);
        },
    );

    it("does not turn an unreadable orphan suspect into a finding", async () => {
        const fileUrl = await putFile(newUrl("worksheets"));
        const report = await audit({ fileSystem: scripted({ [pathOf(fileUrl)]: ["actual", denied()] }) });
        expectIncomplete(report, "ok");
        expect(found(report)).toEqual({});
        expect(report.summary).toMatchObject({ inconclusive: 1, physicalFiles: 0, logicalBytes: 0 });
    });
});

describe("a file that can be inspected again", () => {
    it("confirms a file that is still missing", async () => {
        const { fileUrl } = await addWorksheet();
        const report = await audit({ fileSystem: scripted({ [pathOf(fileUrl)]: [MISSING, MISSING] }) });
        expect(report).toMatchObject({ status: "critical", complete: true, summary: { missingFiles: 1, inconclusive: 0 } });
    });

    it("treats a file that came back as transient", async () => {
        const { fileUrl } = await addWorksheet();
        await putFile(fileUrl);
        const report = await audit({ fileSystem: scripted({ [pathOf(fileUrl)]: [MISSING, "actual"] }) });
        expect(report).toMatchObject({ status: "ok", complete: true, failures: [] });
        expect(found(report)).toEqual({});
        expect(report.summary).toMatchObject({ transientObservations: 1, inconclusive: 0 });
    });

    it("treats a row that was deleted normally as transient", async () => {
        const { id, fileUrl } = await addWorksheet();
        let reads = 0;
        const reader: StorageAuditDatabase = {
            ...database,
            readOwnership: async (urls) => {
                const ownership = await database.readOwnership(urls);
                if (urls.includes(fileUrl) && ++reads === 1) {
                    await prisma.$transaction([
                        prisma.worksheetUpload.delete({ where: { id } }),
                        prisma.fileDeletionOutbox.create({ data: { fileUrl } }),
                    ]);
                }
                return ownership;
            },
        };
        const report = await audit({ database: reader });
        expect(report).toMatchObject({ status: "ok", complete: true });
        expect(report.summary).toMatchObject({ transientObservations: 1, inconclusive: 0 });
    });
});

describe("storage layout at the end of the audit", () => {
    const dataRoot = join(sandboxRoot, ".data");
    const worksheets = join(uploadsRoot, "worksheets");
    const homeVisits = join(uploadsRoot, "home-visits");
    /** The layout is inspected exactly twice, so the second step is the final state. */
    const endsWith = (path: string, final: Step): AuditFileSystem => scripted({ [path]: ["actual", final] });
    const removeCategories = async (): Promise<void> => {
        for (const path of [worksheets, homeVisits]) await rm(path, { recursive: true });
    };

    it("stays healthy when unused folders remain absent", async () => {
        await removeCategories();
        const report = await audit();
        expect(report).toMatchObject({ status: "ok", complete: true, failures: [] });
        expect(report.categories.worksheets.directory).toBe("unused");
    });

    describe.each([
        ["uploads becomes inaccessible", uploadsRoot, denied(), "storage:uploads", "EACCES"],
        ["uploads disappears", uploadsRoot, MISSING, "storage:uploads", "is-missing"],
        ["uploads becomes a link", uploadsRoot, LINK, "storage:uploads", "is-symbolic-link"],
        [".data becomes inaccessible", dataRoot, denied("EIO"), "storage:.data", "EIO"],
    ] as const)("when %s", (_name, path, final, phase, code) => {
        it("is incomplete although no category was used", async () => {
            await removeCategories();
            const before = await captureState();
            const report = await audit({ fileSystem: endsWith(path, final) });
            expectIncomplete(report, "ok");
            expect(report.failures).toEqual([{ phase, code }]);
            expect(found(report)).toEqual({});
            expect(report.summary).toMatchObject({ liveReferences: 0, missingFiles: 0 });
            expect(report.categories.worksheets.directory).toBe("unavailable");
            expect(await captureState()).toEqual(before);
        });

        it("describes the event once when both folders were scanned", async () => {
            const report = await audit({ fileSystem: endsWith(path, final) });
            expectIncomplete(report, "ok");
            expect(report.failures).toEqual([{ phase, code }]);
        });
    });

    it.each([
        ["disappears", MISSING, "CHANGED_DURING_AUDIT"],
        ["is replaced", { kind: "directory", size: 0, mtimeMs: 0, identity: "other" }, "CHANGED_DURING_AUDIT"],
        ["becomes a link", LINK, "is-symbolic-link"],
        ["becomes inaccessible", denied(), "EACCES"],
    ] as [string, Step, string][])("is incomplete when one folder %s", async (_name, final, code) => {
        await putFile((await addPhoto()).fileUrl);
        const report = await audit({ fileSystem: endsWith(worksheets, final) });
        expectIncomplete(report, "ok");
        expect(report.failures).toEqual([{ phase: "storage:worksheets", code }]);
        expect(report.categories["home-visits"]).toMatchObject({ directory: "available", physicalFiles: 1 });
    });

    it("does not vouch for a folder that was created during the audit", async () => {
        await removeCategories();
        const create = async (): Promise<EntryObservation> => {
            await mkdir(worksheets);
            await putFile((await addWorksheet()).fileUrl);
            return inspectActual(worksheets);
        };
        const report = await audit({ fileSystem: scripted({ [worksheets]: ["actual", create] }) });
        expectIncomplete(report, "ok");
        expect(found(report)).toEqual({});
        expect(report.failures).toEqual([{ phase: "storage:worksheets", code: "CREATED_DURING_AUDIT" }]);
        expect(report.categories.worksheets.directory).toBe("unavailable");
        // The next audit covers the new folder.
        expect(await audit()).toMatchObject({ status: "ok", complete: true });
    });

    it("reports a folder once when rows already showed that it was absent", async () => {
        await rm(worksheets, { recursive: true });
        await addWorksheet();
        const create = async (): Promise<EntryObservation> => {
            await mkdir(worksheets);
            return inspectActual(worksheets);
        };
        const report = await audit({ fileSystem: scripted({ [worksheets]: ["actual", create] }) });
        expectIncomplete(report, "ok");
        expect(report.failures).toEqual([{ phase: "storage:worksheets", code: "MISSING_WITH_REFERENCES" }]);
    });

    it("keeps an earlier failure after the storage recovers", async () => {
        await addWorksheet();
        const report = await audit({ fileSystem: scripted({ [uploadsRoot]: [denied(), "actual"] }) });
        expectIncomplete(report, "ok");
        expect(report.failures).toEqual([{ phase: "storage:uploads", code: "EACCES" }]);
        expect(found(report)).toEqual({});
    });

    it("does not repeat a failure that lasts for the whole audit", async () => {
        const root = await audit({ fileSystem: scripted({ [uploadsRoot]: [denied(), denied()] }) });
        expect(root.failures).toEqual([{ phase: "storage:uploads", code: "EACCES" }]);
        const folder = await audit({ fileSystem: scripted({ [worksheets]: [LINK, LINK] }) });
        expect(folder.failures).toEqual([{ phase: "storage:worksheets", code: "is-symbolic-link" }]);
    });

    it("keeps a confirmed critical finding when the root fails at the end", async () => {
        await addWorksheet();
        await addJob(newUrl("worksheets"), { dueInMs: -30 * HOUR });
        const report = await audit({ fileSystem: endsWith(uploadsRoot, denied()) });
        expectIncomplete(report, "critical");
        expect(found(report)).toEqual({ missingLiveFile: 1, overdueDeletionJob: 1 });
        expect(report.failures).toEqual([{ phase: "storage:uploads", code: "EACCES" }]);
    });
});

describe("the command", () => {
    async function runCommand(fileSystem: AuditFileSystem, ...args: string[]) {
        await writeFile(join(sandboxRoot, "package.json"), '{"name":"krunangfah"}');
        const spy = vi.spyOn(nodeAuditFileSystem, "inspect").mockImplementation(fileSystem.inspect);
        const output: string[] = [];
        const diagnostics: string[] = [];
        const exitCode = await runStorageAuditCli(args, {
            workingDirectory: sandboxRoot,
            createClient: () => ({
                $transaction: prisma.$transaction.bind(prisma), $disconnect: async () => undefined,
            }) as unknown as typeof prisma,
            writeOutput: (text) => void output.push(text),
            writeDiagnostic: (text) => void diagnostics.push(text),
        });
        spy.mockRestore();
        return { exitCode, stdout: output.join("\n"), stderr: diagnostics.join("\n") };
    }

    it("exits 3 for an unreadable recheck and still shows a confirmed critical finding", async () => {
        await addWorksheet();
        const { fileUrl } = await addWorksheet();
        const script = (): AuditFileSystem => scripted({ [pathOf(fileUrl)]: [MISSING, denied()] });
        const json = await runCommand(script(), "--json");
        expect(json.exitCode).toBe(3);
        expect(JSON.parse(json.stdout)).toMatchObject({
            schemaVersion: 1, status: "error", complete: false, findingSeverity: "critical",
            summary: { missingFiles: 1, inconclusive: 1 }, failures: UNREADABLE_WORKSHEETS,
        });
        const text = await runCommand(script());
        expect(text.exitCode).toBe(3);
        expect(text.stdout).toContain("สรุป: ตรวจไม่ครบ (ERROR / INCOMPLETE)");
        expect(text.stdout).toContain("ระดับของผลที่ยืนยันแล้ว: วิกฤต (CRITICAL)");
        expect(text.stderr).toContain("INACCESSIBLE_ENTRIES");
    });

    it("exits 3 when empty storage becomes unreadable at the end", async () => {
        for (const folder of ["worksheets", "home-visits"]) await rm(join(uploadsRoot, folder), { recursive: true });
        const script = (): AuditFileSystem => scripted({ [uploadsRoot]: ["actual", denied()] });
        const json = await runCommand(script(), "--json");
        expect(json.exitCode).toBe(3);
        expect(JSON.parse(json.stdout)).toMatchObject({ status: "error", complete: false, findingSeverity: "ok" });
        const text = await runCommand(script());
        expect(text.exitCode).toBe(3);
        expect(text.stdout).not.toContain("ไม่พบความผิดปกติ");
        expect(`${json.stdout}${text.stdout}${text.stderr}`).not.toContain(sandboxRoot);
    });
});
