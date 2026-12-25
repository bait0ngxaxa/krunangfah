import { createHash } from "node:crypto";

/** SHA-256 of an ordered request tuple. JSON encoding keeps part boundaries unambiguous. */
export function hashRequest(parts: readonly (string | null)[]): string {
    return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}
