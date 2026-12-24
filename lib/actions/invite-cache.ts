import { logError } from "@/lib/utils/logging";
import { revalidatePath } from "next/cache";

export function revalidateInvitePath(path: string): void {
    try {
        revalidatePath(path);
    } catch (error) {
        logError("Invite cache invalidation failed after commit", error);
    }
}
