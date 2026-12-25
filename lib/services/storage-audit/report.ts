import type { ManagedUploadCategory } from "@/lib/constants/uploads";
import type { FindingCollector } from "./findings";
import {
    REPORT_SCHEMA_VERSION,
    type AuditFailure,
    type AuditStatus,
    type CategoryReport,
    type OutboxReport,
    type StorageAuditOptions,
    type StorageAuditReport,
} from "./types";

export const EXIT_CODES: Record<AuditStatus, number> = {
    ok: 0,
    warning: 1,
    critical: 2,
    error: 3,
};

interface ReportInput {
    startedAt: Date;
    finishedAt: Date;
    databaseTime: Date | null;
    options: StorageAuditOptions;
    categories: Record<ManagedUploadCategory, CategoryReport>;
    outbox: OutboxReport | null;
    findings: FindingCollector;
    failures: AuditFailure[];
}

function summarize({ categories, findings }: ReportInput): Record<string, number> {
    const reports = Object.values(categories);
    const sum = (pick: (report: CategoryReport) => number): number =>
        reports.reduce((total, report) => total + pick(report), 0);
    return {
        liveReferences: sum((report) => report.liveReferences),
        retiredReferences: sum((report) => report.retiredReferences),
        entriesInspected: sum((report) => report.entriesInspected),
        physicalFiles: sum((report) => report.physicalFiles),
        logicalBytes: sum((report) => report.logicalBytes),
        missingFiles: findings.total("missingLiveFile"),
        nonRegularFiles: findings.total("liveReferenceNotRegularFile"),
        sizeMismatches: findings.total("sizeMismatch"),
        orphanCandidates: findings.total("orphanCandidate"),
        orphanCandidateBytes: sum((report) => report.orphanCandidateBytes),
        recentUnreferencedFiles: findings.total("recentUnreferencedFile"),
        pendingDeletionFiles: findings.total("pendingDeletionFile"),
        pendingDeletionBytes: sum((report) => report.pendingDeletionBytes),
        processedDeletionFilesRemaining: findings.total("processedDeletionFileRemains"),
        retiredFilesRetained: findings.total("retiredFileRetained"),
        retiredFilesMissingWithoutJob: findings.total("retiredFileMissingWithoutJob"),
        liveDeletionConflicts: findings.total("liveDeletionConflict"),
        invalidReferences: findings.total("invalidReference"),
        unexpectedEntries: findings.total("unexpectedEntry"),
        inconclusive: sum((report) => report.unverifiedReferences + report.inaccessibleEntries),
        transientObservations: sum((report) => report.transientObservations),
    };
}

export function buildReport(input: ReportInput): StorageAuditReport {
    const { startedAt, finishedAt, databaseTime, options, categories, outbox } = input;
    const complete = input.failures.length === 0;
    const findingSeverity = input.findings.severity();
    const findings = input.findings.groups();
    const groups = Object.values(findings);
    const findingsOmitted = groups.reduce((total, { omitted }) => total + omitted, 0);
    return {
        schemaVersion: REPORT_SCHEMA_VERSION,
        startedAt: startedAt.toISOString(),
        finishedAt: finishedAt.toISOString(),
        durationMs: finishedAt.getTime() - startedAt.getTime(),
        databaseTime: databaseTime?.toISOString() ?? null,
        status: complete ? findingSeverity : "error",
        findingSeverity,
        complete,
        configuration: options,
        summary: summarize(input),
        categories,
        outbox,
        findings,
        failures: input.failures,
        findingsReturned: groups.reduce((total, { samples }) => total + samples.length, 0),
        findingsOmitted,
        truncated: findingsOmitted > 0,
    };
}
