/* eslint-disable security/detect-object-injection -- every key is a member of a fixed union, never input */
import { MANAGED_UPLOAD_LOCATIONS, type ManagedUploadCategory } from "@/lib/constants/uploads";
import { createCategoryReport, type CategoryScan } from "./context";
import type { StorageAuditDatabase } from "./database";
import { toSafeErrorCode } from "./error-code";
import { scanFiles } from "./file-scan";
import {
    inspectStorageLayout,
    nodeAuditFileSystem,
    type AuditFileSystem,
    type StorageFolder,
    type StorageLayout,
} from "./file-system";
import { FindingCollector } from "./findings";
import { scanOutbox } from "./outbox-scan";
import { scanReferences } from "./reference-scan";
import { buildReport } from "./report";
import type {
    AuditFailure,
    CategoryReport,
    OutboxReport,
    StorageAuditOptions,
    StorageAuditReport,
} from "./types";

export interface StorageAuditInput {
    /** The application root that holds `.data/uploads`. */
    appRoot: string;
    options: StorageAuditOptions;
    database: StorageAuditDatabase;
    fileSystem?: AuditFileSystem;
    now?: () => Date;
}

interface AuditRun extends Required<StorageAuditInput> {
    findings: FindingCollector;
    failures: AuditFailure[];
    layout: StorageLayout;
    categories: Record<ManagedUploadCategory, CategoryReport>;
}

/** Keeps earlier findings when one step fails, and marks the audit incomplete. */
async function attempt<T>(
    failures: AuditFailure[],
    phase: string,
    step: () => Promise<T>,
): Promise<T | null> {
    try {
        return await step();
    } catch (error) {
        failures.push({ phase, code: toSafeErrorCode(error) });
        return null;
    }
}

function judgeCategory(category: ManagedUploadCategory, run: AuditRun): void {
    const report = run.categories[category];
    if (run.layout.folders[category].state === "missing" && report.unverifiedReferences > 0) {
        // An unused category has no folder yet. One with rows has lost its storage.
        report.directory = "unavailable";
        run.failures.push({ phase: `storage:${category}`, code: "MISSING_WITH_REFERENCES" });
    }
    if (report.inaccessibleEntries > 0) {
        run.failures.push({ phase: `files:${category}`, code: "INACCESSIBLE_ENTRIES" });
    }
    report.suspectedMountProblem =
        report.missingFiles > 0 &&
        report.missingFiles === report.liveReferences &&
        report.physicalFiles === 0;
}

async function scanCategory(category: ManagedUploadCategory, run: AuditRun): Promise<void> {
    const scan: CategoryScan = {
        ...run,
        category,
        folder: run.layout.folders[category],
        report: run.categories[category],
    };
    await attempt(run.failures, `references:${category}`, () => scanReferences(scan));
    await attempt(run.failures, `files:${category}`, () => scanFiles(scan));
    judgeCategory(category, run);
}

/** Judges one folder by its state at the end. Returns the code of an unreported change. */
function judgeFinalFolder(
    before: StorageFolder,
    after: StorageFolder,
    report: CategoryReport,
): string | null {
    // The layout failure that made this folder unavailable already describes the event.
    if (before.state === "available" && after.state !== "unavailable") {
        return before.identity === after.identity ? null : "CHANGED_DURING_AUDIT";
    }
    if (report.directory !== "unused" || after.state === "missing") return null;
    // The folder was absent when it was scanned, so nothing in it has been checked.
    report.directory = "unavailable";
    return after.state === "available" ? "CREATED_DURING_AUDIT" : null;
}

/**
 * Inspects the layout once more and adds what is new. Failures from the start stay,
 * even if the storage has recovered, because the scans ran without it.
 */
async function verifyFinalLayout(run: AuditRun): Promise<void> {
    const after = await inspectStorageLayout(run.fileSystem, run.appRoot);
    const isReported = ({ phase, code }: AuditFailure): boolean =>
        run.failures.some((failure) => failure.phase === phase && failure.code === code);
    run.failures.push(...after.failures.filter((failure) => !isReported(failure)));

    for (const { category } of MANAGED_UPLOAD_LOCATIONS) {
        const code = judgeFinalFolder(
            run.layout.folders[category],
            after.folders[category],
            run.categories[category],
        );
        if (code) run.failures.push({ phase: `storage:${category}`, code });
    }
}

/**
 * Compares upload rows, files and deletion jobs without changing any of them.
 * PostgreSQL and the disk are read at different times, so this is not a snapshot.
 */
export async function runStorageAudit(input: StorageAuditInput): Promise<StorageAuditReport> {
    const { fileSystem = nodeAuditFileSystem, now = () => new Date() } = input;
    const startedAt = now();
    const layout = await inspectStorageLayout(fileSystem, input.appRoot);
    const { folders } = layout;
    const run: AuditRun = {
        ...input,
        fileSystem,
        now,
        layout,
        findings: new FindingCollector(input.options),
        failures: [...layout.failures],
        categories: {
            "home-visits": createCategoryReport(folders["home-visits"]),
            worksheets: createCategoryReport(folders.worksheets),
        },
    };

    const databaseTime = await attempt(run.failures, "database", input.database.readTime);
    let outbox: OutboxReport | null = null;
    if (databaseTime) {
        for (const { category } of MANAGED_UPLOAD_LOCATIONS) await scanCategory(category, run);
        outbox = await attempt(run.failures, "outbox", () => scanOutbox({ ...run, databaseTime }));
        await verifyFinalLayout(run);
    }
    return buildReport({ ...run, startedAt, finishedAt: now(), databaseTime, outbox });
}
