import { join } from "node:path";
import { inBatches, mapBounded } from "./bounded";
import type { CategoryScan } from "./context";
import type { Ownership } from "./database";
import type { EntryObservation } from "./file-system";
import { describeEntry, toManagedUrl } from "./targets";
import type { FindingKind } from "./types";

const HOUR_MS = 60 * 60 * 1_000;

/** Findings that must be seen twice. The others describe ordinary states. */
const RECHECKED_KINDS: ReadonlySet<FindingKind | null> = new Set<FindingKind>([
    "orphanCandidate",
    "processedDeletionFileRemains",
]);

interface FileObservation {
    name: string;
    entry: EntryObservation;
    /** Null for a referenced file, or for an entry that could not be judged. */
    kind: FindingKind | null;
}

/**
 * Applies the first matching rule: live owner, unfinished job, finished job, retired
 * owner, and only then age. A file exactly at the grace period or dated in the future
 * is still recent.
 */
function classifyRegularFile(
    fileUrl: string,
    mtimeMs: number,
    ownership: Ownership,
    orphanBeforeMs: number,
): FindingKind | null {
    const owners = ownership.references.get(fileUrl) ?? [];
    if (owners.some(({ live }) => live)) return null;
    const job = ownership.jobs.get(fileUrl);
    if (job) return job.processed ? "processedDeletionFileRemains" : "pendingDeletionFile";
    if (owners.length > 0) return "retiredFileRetained";
    return mtimeMs < orphanBeforeMs ? "orphanCandidate" : "recentUnreferencedFile";
}

async function observe(scan: CategoryScan, names: readonly string[]): Promise<FileObservation[]> {
    const entries = await mapBounded(names, (name) =>
        scan.fileSystem.inspect(join(scan.folder.path, name)),
    );
    const urls = names.map((name) => toManagedUrl(scan.category, name));
    const ownership = await scan.database.readOwnership(urls.filter((url) => url !== null));
    const orphanBeforeMs = scan.now().getTime() - scan.options.graceHours * HOUR_MS;

    return names.map((name, index) => {
        const entry = entries.at(index) ?? { kind: "missing" };
        const url = urls.at(index) ?? null;
        if (entry.kind === "missing" || entry.kind === "inaccessible") {
            return { name, entry, kind: null };
        }
        const kind =
            entry.kind !== "file" || url === null
                ? "unexpectedEntry"
                : classifyRegularFile(url, entry.mtimeMs, ownership, orphanBeforeMs);
        return { name, entry, kind };
    });
}

function record(scan: CategoryScan, { name, entry, kind }: FileObservation): void {
    const { report, findings } = scan;
    if (entry.kind === "missing") {
        report.transientObservations += 1;
        return;
    }
    if (entry.kind === "inaccessible") {
        report.inaccessibleEntries += 1;
        return;
    }
    if (entry.kind === "file") {
        report.physicalFiles += 1;
        report.logicalBytes += entry.size;
        if (kind === "orphanCandidate") report.orphanCandidateBytes += entry.size;
        if (kind === "pendingDeletionFile") report.pendingDeletionBytes += entry.size;
        if (kind === "recentUnreferencedFile" && entry.mtimeMs > scan.now().getTime()) {
            report.futureModifiedFiles += 1;
        }
    }
    if (!kind) return;
    findings.add(kind, {
        file: describeEntry(scan.category, name),
        detail: kind === "unexpectedEntry" ? entry.kind : null,
    });
}

/** Observes suspects again and returns each file once, with its settled classification. */
async function settle(
    scan: CategoryScan,
    observations: readonly FileObservation[],
): Promise<FileObservation[]> {
    const suspects = observations.filter(({ kind }) => RECHECKED_KINDS.has(kind));
    if (suspects.length === 0) return [...observations];

    const rechecked = new Map(
        (await observe(scan, suspects.map(({ name }) => name))).map((item) => [item.name, item]),
    );
    return observations.map((first) => {
        const second = rechecked.get(first.name);
        if (!second) return first;
        if (second.kind !== first.kind && second.entry.kind === "file") {
            scan.report.transientObservations += 1;
        }
        return second;
    });
}

/** Classifies every entry directly inside one managed folder. Never enters a subfolder. */
export async function scanFiles(scan: CategoryScan): Promise<void> {
    if (scan.folder.state !== "available") return;
    for await (const names of inBatches(scan.fileSystem.listNames(scan.folder.path))) {
        scan.report.entriesInspected += names.length;
        const settled = await settle(scan, await observe(scan, names));
        for (const observation of settled) record(scan, observation);
    }
}
