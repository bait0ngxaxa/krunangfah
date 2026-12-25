import { join } from "node:path";
import { mapBounded, readPages } from "./bounded";
import type { CategoryScan } from "./context";
import type { Ownership, UploadReference } from "./database";
import type { EntryObservation } from "./file-system";
import { describeUrl, parseAuditTarget } from "./targets";
import type { FindingKind } from "./types";

interface ReferenceObservation {
    reference: UploadReference;
    /** Null when the URL is unsupported or the folder cannot be checked. */
    entry: EntryObservation | null;
    kinds: FindingKind[];
}

function classifyFile(
    { live, fileSize }: UploadReference,
    entry: EntryObservation | null,
    hasJob: boolean,
): FindingKind | null {
    if (!entry || entry.kind === "inaccessible") return null;
    if (!live) {
        return entry.kind === "missing" && !hasJob ? "retiredFileMissingWithoutJob" : null;
    }
    if (entry.kind === "missing") return "missingLiveFile";
    if (entry.kind !== "file") return "liveReferenceNotRegularFile";
    return entry.size === fileSize ? null : "sizeMismatch";
}

/** Judges one row by the database state read after its file was inspected. */
function classify(
    scan: CategoryScan,
    { id, fileUrl }: UploadReference,
    entry: EntryObservation | null,
    ownership: Ownership,
): FindingKind[] {
    const owners = ownership.references.get(fileUrl) ?? [];
    const current = owners.find((owner) => owner.id === id);
    // The row was deleted in the meantime, so it no longer promises a file.
    if (!current) return [];

    const job = ownership.jobs.get(fileUrl);
    const kinds: (FindingKind | null)[] = [classifyFile(current, entry, job !== undefined)];
    if (current.live) {
        if (job) {
            kinds.push(job.processed ? "liveReferenceWithProcessedDeletion" : "liveDeletionConflict");
        }
        if (owners.filter(({ live }) => live).length > 1) kinds.push("sharedOwnership");
        if (parseAuditTarget(fileUrl)?.category !== scan.category) kinds.push("invalidReference");
    }
    return kinds.filter((kind) => kind !== null);
}

/**
 * Inspects files first and reads ownership second. An upload writes its file before
 * its row, and a deletion removes the row before the file, so a row that still exists
 * after its file was seen missing is a real inconsistency.
 */
async function observe(
    scan: CategoryScan,
    references: readonly UploadReference[],
): Promise<ReferenceObservation[]> {
    const entries = await mapBounded(references, async ({ fileUrl }) => {
        const target = parseAuditTarget(fileUrl);
        if (target?.category !== scan.category || scan.folder.state !== "available") return null;
        return scan.fileSystem.inspect(join(scan.folder.path, target.fileName));
    });
    const ownership = await scan.database.readOwnership(references.map(({ fileUrl }) => fileUrl));
    return references.map((reference, index) => {
        const entry = entries.at(index) ?? null;
        return { reference, entry, kinds: classify(scan, reference, entry, ownership) };
    });
}

function describeDetail(kind: FindingKind, entry: EntryObservation | null): string | null {
    return kind === "liveReferenceNotRegularFile" ? (entry?.kind ?? null) : null;
}

function countReferences(scan: CategoryScan, observations: readonly ReferenceObservation[]): void {
    const { report, category, folder } = scan;
    for (const { reference, entry } of observations) {
        if (reference.live) report.liveReferences += 1;
        else report.retiredReferences += 1;
        if (entry?.kind === "inaccessible") report.inaccessibleEntries += 1;
        const isManaged = parseAuditTarget(reference.fileUrl)?.category === category;
        if (isManaged && folder.state !== "available") report.unverifiedReferences += 1;
    }
}

/**
 * Reports what two observations agree on. A dropped suspicion counts as a change only
 * when the second look succeeded. If that look failed, the file's state is unknown and
 * the audit is incomplete. Findings that rest on the database alone are still confirmed.
 */
function recordConfirmed(
    scan: CategoryScan,
    first: ReferenceObservation,
    second: ReferenceObservation | undefined,
): void {
    const confirmed = first.kinds.filter((kind) => second?.kinds.includes(kind));
    if (second?.entry?.kind === "inaccessible") {
        // The first look has already counted a file that it could not inspect either.
        if (first.entry?.kind !== "inaccessible") scan.report.inaccessibleEntries += 1;
    } else if (confirmed.length < first.kinds.length) {
        scan.report.transientObservations += 1;
    }
    const { fileUrl, recordType, id } = first.reference;
    for (const kind of confirmed) {
        if (kind === "missingLiveFile") scan.report.missingFiles += 1;
        scan.findings.add(kind, {
            file: describeUrl(fileUrl),
            recordType,
            recordId: id,
            detail: describeDetail(kind, first.entry),
        });
    }
}

/** Checks every database row of one category against its file and its deletion job. */
export async function scanReferences(scan: CategoryScan): Promise<void> {
    const pages = readPages((afterId, take) =>
        scan.database.readReferencePage(scan.category, afterId, take),
    );
    for await (const page of pages) {
        const observations = await observe(scan, page);
        countReferences(scan, observations);

        const suspects = observations.filter(({ kinds }) => kinds.length > 0);
        if (suspects.length === 0) continue;
        const rechecked = await observe(scan, suspects.map(({ reference }) => reference));
        suspects.forEach((suspect, index) => recordConfirmed(scan, suspect, rechecked.at(index)));
    }
}
