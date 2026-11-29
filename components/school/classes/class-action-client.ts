import type {
    ClassActionResponse,
    SchoolClassItem,
} from "@/types/school-setup.types";

const CONNECTION_FAILURE = "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองอีกครั้ง";

/**
 * A server action can reject (offline, deploy in progress). Turning that into
 * a failed response keeps every row and form out of a stuck "saving" state.
 */
export async function settleClassAction(
    run: () => Promise<ClassActionResponse>,
): Promise<ClassActionResponse> {
    try {
        return await run();
    } catch {
        return { success: false, message: CONNECTION_FAILURE };
    }
}

/** Failure text for a response; a success without data is still a failure. */
export function classActionFailure(
    response: ClassActionResponse,
    fallback: string,
): string {
    return response.success ? fallback : response.message || fallback;
}

/** Restoring an archived class can return an id already shown; replace it. */
export function mergeAddedClasses(
    current: ReadonlyArray<SchoolClassItem>,
    added: ReadonlyArray<SchoolClassItem>,
): SchoolClassItem[] {
    const addedIds = new Set(added.map((schoolClass) => schoolClass.id));
    return [
        ...current.filter((schoolClass) => !addedIds.has(schoolClass.id)),
        ...added,
    ].sort((a, b) => a.name.localeCompare(b.name, "th"));
}
