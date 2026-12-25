import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { nodeAuditFileSystem } from "@/lib/services/storage-audit/file-system";
import { pathOf, removeSandbox, sandboxRoot } from "./helpers/upload-fixture";
import {
    addJob, addPhoto, addWorksheet, audit, clearStorage, found, HOUR, newUrl, prepareStorage, putFile, retireVisit,
    sampleName, touch, uploadsRoot,
} from "./helpers/storage-audit-fixture";

beforeEach(prepareStorage);
afterEach(clearStorage);
afterAll(removeSandbox);

describe("healthy storage", () => {
    it("is healthy when nothing has been uploaded", async () => {
        const report = await audit();
        expect(report).toMatchObject({ schemaVersion: 1, status: "ok", complete: true, failures: [], truncated: false });
        expect(found(report)).toEqual({});
        expect(report.outbox).toMatchObject({ total: 0, unfinished: 0, oldestUnfinishedAgeSeconds: null });
    });

    it("counts matching files of both categories", async () => {
        await putFile((await addWorksheet()).fileUrl);
        await putFile((await addWorksheet()).fileUrl);
        await putFile((await addPhoto()).fileUrl);
        const report = await audit();
        expect(report.status).toBe("ok");
        expect(found(report)).toEqual({});
        expect(report.summary).toMatchObject({ liveReferences: 3, physicalFiles: 3, logicalBytes: 12, inconclusive: 0 });
        expect(report.categories.worksheets).toMatchObject({ liveReferences: 2, physicalFiles: 2, logicalBytes: 8 });
        expect(report.categories["home-visits"]).toMatchObject({ liveReferences: 1, physicalFiles: 1, logicalBytes: 4 });
    });

    it("accepts a category folder that was never needed", async () => {
        await rm(join(uploadsRoot, "home-visits"), { recursive: true });
        const report = await audit();
        expect(report).toMatchObject({ status: "ok", complete: true });
        expect(report.categories["home-visits"].directory).toBe("unused");
    });
});

describe("files of live rows", () => {
    it.each([["worksheet", addWorksheet], ["home visit photo", addPhoto]] as const)(
        "reports a missing %s as critical", async (_name, add) => {
            const intact = await add();
            await putFile(intact.fileUrl);
            const { id, fileUrl } = await add();
            const report = await audit();
            expect(report).toMatchObject({ status: "critical", complete: true });
            expect(found(report)).toEqual({ missingLiveFile: 1 });
            expect(report.findings.missingLiveFile.samples).toMatchObject([{ recordId: id, file: sampleName(fileUrl) }]);
        },
    );

    it("points to the mount when every file of a category is missing", async () => {
        await addWorksheet();
        await addWorksheet();
        const report = await audit();
        expect(found(report)).toEqual({ missingLiveFile: 2 });
        expect(report.categories.worksheets.suspectedMountProblem).toBe(true);
        expect(report.categories["home-visits"].suspectedMountProblem).toBe(false);
    });

    it("tells a directory from a missing file", async () => {
        await mkdir(pathOf((await addWorksheet()).fileUrl));
        const report = await audit();
        expect(report.status).toBe("critical");
        expect(found(report)).toEqual({ liveReferenceNotRegularFile: 1, unexpectedEntry: 1 });
        expect(report.findings.liveReferenceNotRegularFile.samples[0]?.detail).toBe("directory");
    });

    it("warns about a different size", async () => {
        await putFile((await addWorksheet()).fileUrl, { content: "truncated?" });
        const report = await audit();
        expect(report.status).toBe("warning");
        expect(found(report)).toEqual({ sizeMismatch: 1 });
    });

    it.each(["/uploads/worksheets/a.png", "/api/uploads/worksheets/../a.png", "/api/uploads/worksheets/a.png?x=1"])(
        "reports the malformed URL %s without calling its file missing", async (fileUrl) => {
            await addWorksheet(fileUrl);
            const report = await audit();
            expect(report.status).toBe("warning");
            expect(found(report)).toEqual({ invalidReference: 1 });
            expect(JSON.stringify(report)).not.toContain(fileUrl);
        },
    );

    it("reports one file with live owners in both tables", async () => {
        const fileUrl = await putFile(newUrl("home-visits"));
        await addPhoto(fileUrl);
        await addWorksheet(fileUrl);
        const report = await audit();
        expect(found(report)).toEqual({ sharedOwnership: 2, invalidReference: 1 });
        expect(report.summary.physicalFiles).toBe(1);
    });
});

describe("storage that cannot be checked", () => {
    it("does not call files missing when the storage root is gone", async () => {
        await addWorksheet();
        await rm(join(sandboxRoot, ".data"), { recursive: true });
        const report = await audit();
        expect(report).toMatchObject({ status: "error", complete: false, summary: { inconclusive: 1 } });
        expect(found(report)).toEqual({});
        expect(report.failures).toEqual([{ phase: "storage:.data", code: "is-missing" }]);
    });

    it("does not call files missing when their category folder is gone", async () => {
        await addWorksheet();
        await rm(join(uploadsRoot, "worksheets"), { recursive: true });
        const report = await audit();
        expect(report).toMatchObject({ status: "error", complete: false });
        expect(found(report)).toEqual({});
        expect(report.failures).toEqual([{ phase: "storage:worksheets", code: "MISSING_WITH_REFERENCES" }]);
        expect(report.categories.worksheets).toMatchObject({ directory: "unavailable", unverifiedReferences: 1 });
    });

    it("keeps a permission error apart from a missing file and from confirmed findings", async () => {
        const locked = pathOf((await addWorksheet()).fileUrl);
        await addPhoto();
        const report = await audit({
            fileSystem: {
                ...nodeAuditFileSystem,
                inspect: async (path) => path === locked
                    ? { kind: "inaccessible", code: "EACCES" } : nodeAuditFileSystem.inspect(path),
            },
        });
        expect(report).toMatchObject({ status: "error", findingSeverity: "critical", complete: false });
        expect(found(report)).toEqual({ missingLiveFile: 1 });
        expect(report.failures).toEqual([{ phase: "files:worksheets", code: "INACCESSIBLE_ENTRIES" }]);
    });

    it("continues with the other category when one folder cannot be listed", async () => {
        await putFile(newUrl("home-visits"));
        const report = await audit({
            fileSystem: {
                ...nodeAuditFileSystem,
                listNames: (directory) => {
                    if (directory.endsWith("worksheets")) throw Object.assign(new Error("/srv/x"), { code: "EACCES" });
                    return nodeAuditFileSystem.listNames(directory);
                },
            },
        });
        expect(report).toMatchObject({ status: "error", findingSeverity: "warning" });
        expect(found(report)).toEqual({ orphanCandidate: 1 });
        expect(report.failures).toEqual([{ phase: "files:worksheets", code: "EACCES" }]);
    });

    it("notices a folder that is replaced during the audit", async () => {
        let inspections = 0;
        const report = await audit({
            fileSystem: {
                ...nodeAuditFileSystem,
                inspect: async (path) => {
                    const entry = await nodeAuditFileSystem.inspect(path);
                    if (!path.endsWith("worksheets") || !("identity" in entry)) return entry;
                    inspections += 1;
                    return { ...entry, identity: `mount-${inspections}` };
                },
            },
        });
        expect(report.failures).toEqual([{ phase: "storage:worksheets", code: "CHANGED_DURING_AUDIT" }]);
        expect(report.status).toBe("error");
    });
});

describe("unreferenced files", () => {
    it("separates old files from recent ones", async () => {
        const old = [await putFile(newUrl("worksheets")), await putFile(newUrl("worksheets"))];
        await putFile(newUrl("home-visits"), { ageMs: HOUR });
        const report = await audit();
        expect(report.status).toBe("warning");
        expect(found(report)).toEqual({ orphanCandidate: 2, recentUnreferencedFile: 1 });
        expect(report.findings.orphanCandidate.samples.map(({ file }) => file)).toEqual(old.map(sampleName).sort());
        expect(report.summary.orphanCandidateBytes).toBe(8);
    });

    it("stays healthy with recent files only, including a future timestamp", async () => {
        await putFile(newUrl("worksheets"), { ageMs: 0 });
        await putFile(newUrl("worksheets"), { ageMs: -72 * HOUR });
        const report = await audit();
        expect(report.status).toBe("ok");
        expect(found(report)).toEqual({ recentUnreferencedFile: 2 });
        expect(report.categories.worksheets.futureModifiedFiles).toBe(1);
    });

    it.each([["exactly at", 0, "recentUnreferencedFile"], ["just past", 1, "orphanCandidate"]] as const)(
        "treats a file %s the grace period as %s ms late", async (_name, lateMs, kind) => {
            const fileUrl = await putFile(newUrl("worksheets"));
            const now = new Date("2026-06-15T00:00:00.000Z");
            await touch(fileUrl, Date.now() - (now.getTime() - 24 * HOUR - lateMs));
            // Some filesystems round the timestamp, so read back what was stored.
            const entry = await nodeAuditFileSystem.inspect(pathOf(fileUrl));
            if (!("mtimeMs" in entry)) throw new Error("Missing fixture");
            const report = await audit({ now: () => new Date(Math.ceil(entry.mtimeMs) + 24 * HOUR + lateMs) });
            expect(found(report)).toEqual({ [kind]: 1 });
        },
    );
});

describe("home visit deletion", () => {
    it("treats a photo queued by a teacher's deletion as ordinary", async () => {
        const { fileUrl } = await addPhoto();
        await putFile(fileUrl);
        await addJob(fileUrl);
        await retireVisit();
        const report = await audit();
        expect(report.status).toBe("ok");
        expect(found(report)).toEqual({ pendingDeletionFile: 1 });
        expect(report.summary).toMatchObject({ liveReferences: 0, retiredReferences: 1, pendingDeletionBytes: 4 });
    });

    it("does not call a cleaned photo missing", async () => {
        await addJob((await addPhoto()).fileUrl, { processed: true });
        await retireVisit();
        const report = await audit();
        expect(report.status).toBe("ok");
        expect(found(report)).toEqual({});
    });

    it("reports a photo that remains after its job finished", async () => {
        const { fileUrl } = await addPhoto();
        await putFile(fileUrl);
        await addJob(fileUrl, { processed: true });
        await retireVisit();
        const report = await audit();
        expect(report.status).toBe("warning");
        expect(found(report)).toEqual({ processedDeletionFileRemains: 1 });
    });

    it("keeps the photo of a recoverable deletion apart from orphans", async () => {
        await putFile((await addPhoto()).fileUrl);
        await retireVisit();
        const report = await audit();
        expect(report.status).toBe("ok");
        expect(found(report)).toEqual({ retiredFileRetained: 1 });
    });

    it("warns when that photo is gone without a deletion job", async () => {
        await addPhoto();
        await retireVisit();
        const report = await audit();
        expect(report.status).toBe("warning");
        expect(found(report)).toEqual({ retiredFileMissingWithoutJob: 1 });
    });
});

describe("deletion jobs", () => {
    it("measures the backlog without calling a scheduled retry late", async () => {
        const job = (options: Parameters<typeof addJob>[1]) => addJob(newUrl("worksheets"), options);
        await job({});
        await job({ dueInMs: HOUR });
        await job({ attempts: 2, dueInMs: HOUR, ageMs: 90 * HOUR, lastError: "EBUSY: locked, unlink '/srv/secret'" });
        await job({ attempts: 1, dueInMs: -HOUR, lastError: "odd /srv/secret" });
        await job({ processed: true });
        const report = await audit();
        expect(report.status).toBe("ok");
        expect(report.outbox).toMatchObject({
            total: 5, processed: 1, unfinished: 4, neverAttempted: 2, due: 2, scheduled: 2, waitingForRetry: 1,
            dueForRetry: 1, withFailedAttempts: 2, withLastError: 2, overdue: 0, repeatedFailures: 0,
            invalidTargets: 0, highestAttempts: 2, errorCategories: { EBUSY: 1, OTHER: 1 },
        });
        expect(report.outbox?.oldestUnfinishedAgeSeconds).toBeGreaterThanOrEqual(90 * 3600);
        expect(report.outbox?.oldestDueDelaySeconds).toBeGreaterThanOrEqual(3599);
        expect(report.outbox?.oldestDueDelaySeconds).toBeLessThan(3700);
        expect(JSON.stringify(report)).not.toContain("/srv");
    });

    it("warns about overdue, repeatedly failing and invalid jobs", async () => {
        await addJob(newUrl("worksheets"), { dueInMs: -25 * HOUR });
        await addJob(newUrl("worksheets"), { attempts: 8, dueInMs: HOUR });
        await addJob("/srv/private/file.png");
        const report = await audit();
        expect(report.status).toBe("warning");
        expect(found(report)).toEqual({
            overdueDeletionJob: 1, repeatedlyFailingDeletionJob: 1, invalidCleanupTarget: 1,
        });
        expect(report.outbox).toMatchObject({ overdue: 1, repeatedFailures: 1, invalidTargets: 1 });
        expect(JSON.stringify(report)).not.toContain("/srv");
        expect((await audit({ overdueHours: 26 })).outbox?.overdue).toBe(0);
    });

    it("tells pending files from files that outlived their job", async () => {
        await addJob(await putFile(newUrl("worksheets")), { attempts: 3, dueInMs: HOUR });
        await addJob(await putFile(newUrl("home-visits")), { processed: true });
        await addJob(newUrl("home-visits"), { processed: true });
        const report = await audit();
        expect(found(report)).toEqual({ pendingDeletionFile: 1, processedDeletionFileRemains: 1 });
        expect(report.summary.pendingDeletionBytes).toBe(4);
    });

    it.each([["worksheet", addWorksheet], ["home visit photo", addPhoto]] as const)(
        "reports a pending deletion of a live %s as critical", async (_name, add) => {
            const { id, fileUrl } = await add();
            await putFile(fileUrl);
            await addJob(fileUrl, { dueInMs: 5 * HOUR });
            const report = await audit();
            expect(report.status).toBe("critical");
            expect(found(report)).toEqual({ liveDeletionConflict: 1 });
            expect(report.findings.liveDeletionConflict.samples).toMatchObject([{ recordId: id }]);
        },
    );

    it("separates a finished job of a live row from the loss of its file", async () => {
        const [kept, lost] = [await addWorksheet(), await addWorksheet()];
        await putFile(kept.fileUrl);
        await addJob(kept.fileUrl, { processed: true });
        await addJob(lost.fileUrl, { processed: true });
        const report = await audit();
        expect(found(report)).toEqual({ missingLiveFile: 1, liveReferenceWithProcessedDeletion: 2 });
    });
});

describe("unexpected entries", () => {
    it("reports subfolders, links and unknown names without following them", async () => {
        const outside = join(sandboxRoot, "outside");
        await mkdir(join(outside), { recursive: true });
        await writeFile(join(outside, "secret.png"), "private");
        const folder = join(uploadsRoot, "worksheets");
        await mkdir(join(folder, "nested"));
        await writeFile(join(folder, "nested", "inner.png"), "inner");
        // Windows allows junctions without extra rights. Linux creates ordinary links.
        await symlink(outside, join(folder, "link.png"), "junction");
        await symlink(join(sandboxRoot, "absent"), join(folder, "broken.png"), "junction");
        await writeFile(join(folder, "รูปนักเรียน.png"), "name");

        const inspected: string[] = [];
        const report = await audit({
            fileSystem: {
                ...nodeAuditFileSystem,
                inspect: (path) => { inspected.push(path); return nodeAuditFileSystem.inspect(path); },
            },
        });
        expect(report.status).toBe("warning");
        expect(found(report)).toEqual({ unexpectedEntry: 4 });
        expect(report.findings.unexpectedEntry.samples.map(({ detail }) => detail).sort())
            .toEqual(["directory", "file", "symbolic-link", "symbolic-link"]);
        expect(report.categories.worksheets).toMatchObject({ entriesInspected: 4, physicalFiles: 1 });
        expect(inspected.filter((path) => /inner|secret|absent/.test(path))).toEqual([]);
        expect(JSON.stringify(report)).not.toContain("นักเรียน");
        await rm(outside, { recursive: true });
    });

    it("refuses a managed folder that is itself a link", async () => {
        const target = join(sandboxRoot, "elsewhere");
        await mkdir(target);
        await writeFile(join(target, "a.png"), "outside");
        await rm(join(uploadsRoot, "worksheets"), { recursive: true });
        await symlink(target, join(uploadsRoot, "worksheets"), "junction");
        const report = await audit();
        expect(report.status).toBe("error");
        expect(report.failures).toEqual([{ phase: "storage:worksheets", code: "is-symbolic-link" }]);
        expect(report.summary.physicalFiles).toBe(0);
        await rm(join(uploadsRoot, "worksheets"));
        await rm(target, { recursive: true });
    });
});

it("does not treat disabled students or schools as deleted", async () => {
    const { activityProgressId } = await addWorksheet();
    await prisma.student.updateMany({
        where: { activityProgress: { some: { id: activityProgressId } } }, data: { disabledAt: new Date() },
    });
    expect(found(await audit())).toEqual({ missingLiveFile: 1 });
});
