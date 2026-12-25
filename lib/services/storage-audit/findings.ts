/* eslint-disable security/detect-object-injection -- every key is a member of a fixed union, never input */
import {
    FINDING_KINDS,
    FINDING_SEVERITY,
    type FindingGroup,
    type FindingKind,
    type FindingSample,
    type StorageAuditOptions,
    type StorageAuditReport,
} from "./types";

function compareSamples(left: FindingSample, right: FindingSample): number {
    const [a, b] = [left, right].map(({ file, recordId }) => `${file ?? ""}\0${recordId ?? ""}`);
    return a < b ? -1 : a > b ? 1 : 0;
}

/** Counts every finding, but keeps only the first samples in name order. */
export class FindingCollector {
    private readonly totals = new Map<FindingKind, number>();
    private readonly samples = new Map<FindingKind, FindingSample[]>();
    private readonly limit: number;

    constructor({ verbose, sampleLimit }: StorageAuditOptions) {
        this.limit = verbose ? sampleLimit : 0;
    }

    add(kind: FindingKind, sample: Partial<FindingSample>): void {
        this.totals.set(kind, this.total(kind) + 1);
        if (this.limit === 0) return;
        const kept = this.samples.get(kind) ?? [];
        kept.push({ file: null, recordType: null, recordId: null, detail: null, ...sample });
        this.samples.set(kind, kept.length >= this.limit * 2 ? this.firstOf(kept) : kept);
    }

    total(kind: FindingKind): number {
        return this.totals.get(kind) ?? 0;
    }

    severity(): StorageAuditReport["findingSeverity"] {
        const found = new Set(
            FINDING_KINDS.filter((kind) => this.total(kind) > 0).map(
                (kind) => FINDING_SEVERITY[kind],
            ),
        );
        if (found.has("critical")) return "critical";
        return found.has("warning") ? "warning" : "ok";
    }

    groups(): Record<FindingKind, FindingGroup> {
        return Object.fromEntries(
            FINDING_KINDS.map((kind) => {
                const samples = this.firstOf(this.samples.get(kind) ?? []);
                const total = this.total(kind);
                return [
                    kind,
                    {
                        severity: FINDING_SEVERITY[kind],
                        total,
                        omitted: total - samples.length,
                        samples,
                    },
                ];
            }),
        ) as Record<FindingKind, FindingGroup>;
    }

    private firstOf(samples: readonly FindingSample[]): FindingSample[] {
        return [...samples].sort(compareSamples).slice(0, this.limit);
    }
}
