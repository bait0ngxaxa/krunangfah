import { createHash } from "node:crypto";
import {
    MANAGED_UPLOAD_LOCATIONS,
    parseManagedUploadUrl,
    type ManagedUploadCategory,
    type ManagedUploadTarget,
} from "@/lib/constants/uploads";

/**
 * Every release has stored names made only of these characters. This is stricter than
 * the cleanup worker: it also refuses queries, fragments, percent-encoding and dotfiles.
 */
const CANONICAL_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,254}$/;

/** Current names are a UUID. Before April 2026 they were an internal ID and a timestamp. */
const GENERATED_FILE_NAMES = [
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z]{3,4}$/,
    /^[a-z0-9]{20,32}_activity\d_\d{10,16}\.[a-z]{3,4}$/,
    /^[a-z0-9]{20,32}_visit_\d{10,16}\.[a-z]{3,4}$/,
];

export function parseAuditTarget(fileUrl: string): ManagedUploadTarget | null {
    const target = parseManagedUploadUrl(fileUrl);
    return target && CANONICAL_FILE_NAME.test(target.fileName) ? target : null;
}

/** The URL that a row or job would use for this directory entry, or null. */
export function toManagedUrl(category: ManagedUploadCategory, fileName: string): string | null {
    const location = MANAGED_UPLOAD_LOCATIONS.find((item) => item.category === category);
    const fileUrl = `${location?.urlPrefix ?? ""}${fileName}`;
    return parseAuditTarget(fileUrl) ? fileUrl : null;
}

function hashOf(value: string): string {
    return createHash("sha256").update(value).digest("hex").slice(0, 12);
}

/** A name that the server did not generate could identify a person, so it is hashed. */
export function describeEntry(category: ManagedUploadCategory, fileName: string): string {
    return GENERATED_FILE_NAMES.some((pattern) => pattern.test(fileName))
        ? `${category}/${fileName}`
        : `${category}/[unrecognized:${hashOf(fileName)}]`;
}

export function describeUrl(fileUrl: string): string {
    const target = parseAuditTarget(fileUrl);
    return target
        ? describeEntry(target.category, target.fileName)
        : `[unsupported:${hashOf(fileUrl)}]`;
}
