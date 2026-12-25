import { readPages } from "./bounded";
import type { StorageAuditDatabase, UnfinishedJob } from "./database";
import type { FindingCollector } from "./findings";
import { describeUrl, parseAuditTarget } from "./targets";
import {
    REPEATED_FAILURE_ATTEMPTS,
    type FindingKind,
    type OutboxReport,
    type StorageAuditOptions,
} from "./types";

const HOUR_MS = 60 * 60 * 1_000;

export interface OutboxScan {
    database: StorageAuditDatabase;
    options: StorageAuditOptions;
    findings: FindingCollector;
    /** PostgreSQL's clock, read once so that every job is judged at the same moment. */
    databaseTime: Date;
}

function createOutboxReport(total: number, processed: number): OutboxReport {
    return {
        total,
        processed,
        unfinished: 0,
        neverAttempted: 0,
        due: 0,
        scheduled: 0,
        waitingForRetry: 0,
        dueForRetry: 0,
        withFailedAttempts: 0,
        withLastError: 0,
        overdue: 0,
        repeatedFailures: 0,
        invalidTargets: 0,
        highestAttempts: 0,
        oldestUnfinishedAgeSeconds: null,
        oldestDueDelaySeconds: null,
        errorCategories: {},
    };
}

function secondsSince(now: Date, past: Date): number {
    return Math.max(0, Math.floor((now.getTime() - past.getTime()) / 1_000));
}

function countSchedule(report: OutboxReport, job: UnfinishedJob, now: Date): void {
    const isDue = job.nextAttemptAt <= now;
    const hasFailed = job.attempts > 0;
    report.unfinished += 1;
    report[isDue ? "due" : "scheduled"] += 1;
    if (hasFailed) {
        report.withFailedAttempts += 1;
        report[isDue ? "dueForRetry" : "waitingForRetry"] += 1;
    } else {
        report.neverAttempted += 1;
    }
    report.highestAttempts = Math.max(report.highestAttempts, job.attempts);
    report.oldestUnfinishedAgeSeconds = Math.max(
        report.oldestUnfinishedAgeSeconds ?? 0,
        secondsSince(now, job.createdAt),
    );
    if (isDue) {
        report.oldestDueDelaySeconds = Math.max(
            report.oldestDueDelaySeconds ?? 0,
            secondsSince(now, job.nextAttemptAt),
        );
    }
}

function findProblems(job: UnfinishedJob, { databaseTime, options }: OutboxScan): FindingKind[] {
    const problems: FindingKind[] = [];
    // Lateness starts when the job became eligible, so a long backoff is not overdue.
    const lateMs = databaseTime.getTime() - job.nextAttemptAt.getTime();
    if (lateMs > options.overdueHours * HOUR_MS) problems.push("overdueDeletionJob");
    if (job.attempts >= REPEATED_FAILURE_ATTEMPTS) problems.push("repeatedlyFailingDeletionJob");
    if (!parseAuditTarget(job.fileUrl)) problems.push("invalidCleanupTarget");
    return problems;
}

/** Measures the deletion backlog. It neither runs nor reschedules any job. */
export async function scanOutbox(scan: OutboxScan): Promise<OutboxReport> {
    const { database, findings, databaseTime } = scan;
    const { total, processed } = await database.countJobs();
    const report = createOutboxReport(total, processed);
    const errors = new Map<string, number>();
    const found = new Map<FindingKind, number>();

    for await (const page of readPages(database.readUnfinishedJobPage)) {
        for (const job of page) {
            countSchedule(report, job, databaseTime);
            if (job.errorCategory !== null) {
                report.withLastError += 1;
                errors.set(job.errorCategory, (errors.get(job.errorCategory) ?? 0) + 1);
            }
            for (const kind of findProblems(job, scan)) {
                found.set(kind, (found.get(kind) ?? 0) + 1);
                findings.add(kind, {
                    file: describeUrl(job.fileUrl),
                    recordType: "deletion_job",
                    recordId: job.id,
                    detail: `attempts=${job.attempts};error=${job.errorCategory ?? "none"}`,
                });
            }
        }
    }
    return {
        ...report,
        overdue: found.get("overdueDeletionJob") ?? 0,
        repeatedFailures: found.get("repeatedlyFailingDeletionJob") ?? 0,
        invalidTargets: found.get("invalidCleanupTarget") ?? 0,
        errorCategories: Object.fromEntries([...errors].sort(([a], [b]) => (a < b ? -1 : 1))),
    };
}
