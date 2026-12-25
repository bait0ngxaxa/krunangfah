/** Extracts a driver code. Messages are dropped because they can hold paths or hosts. */
export function toSafeErrorCode(error: unknown): string {
    if (typeof error !== "object" || error === null) return "UNKNOWN";
    const { code, errorCode } = error as { code?: unknown; errorCode?: unknown };
    for (const candidate of [code, errorCode]) {
        if (typeof candidate === "string" && /^[A-Z][A-Z0-9_]{1,40}$/.test(candidate)) {
            return candidate;
        }
    }
    const name = error instanceof Error ? error.constructor.name : "";
    return /^PrismaClient[A-Za-z]{1,40}$/.test(name) ? name : "UNKNOWN";
}
