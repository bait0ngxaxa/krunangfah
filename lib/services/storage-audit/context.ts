import type { ManagedUploadCategory } from "@/lib/constants/uploads";
import type { StorageAuditDatabase } from "./database";
import type { AuditFileSystem, StorageFolder } from "./file-system";
import type { FindingCollector } from "./findings";
import type { CategoryReport, StorageAuditOptions } from "./types";

/** What one category scan reads from and reports to. */
export interface CategoryScan {
    category: ManagedUploadCategory;
    folder: StorageFolder;
    database: StorageAuditDatabase;
    fileSystem: AuditFileSystem;
    options: StorageAuditOptions;
    findings: FindingCollector;
    report: CategoryReport;
    now: () => Date;
}

export function createCategoryReport(folder: StorageFolder): CategoryReport {
    return {
        directory:
            folder.state === "missing"
                ? "unused"
                : folder.state === "available"
                  ? "available"
                  : "unavailable",
        liveReferences: 0,
        retiredReferences: 0,
        entriesInspected: 0,
        physicalFiles: 0,
        logicalBytes: 0,
        missingFiles: 0,
        orphanCandidateBytes: 0,
        pendingDeletionBytes: 0,
        futureModifiedFiles: 0,
        unverifiedReferences: 0,
        inaccessibleEntries: 0,
        transientObservations: 0,
        suspectedMountProblem: false,
    };
}
