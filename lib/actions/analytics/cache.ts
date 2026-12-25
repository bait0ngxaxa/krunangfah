import { revalidatePath, updateTag } from "next/cache";
import { invalidateEach } from "@/lib/actions/post-commit-revalidation";
import {
    POST_COMMIT_REDIS_TIMEOUT_MS,
    withTimeout,
} from "@/lib/utils/with-timeout";
import { revalidateRedisAnalyticsCache } from "./redis-cache";

const ANALYTICS_TAG = "analytics";
export const ANALYTICS_OVERVIEW_TAG = "analytics-overview";

function getAnalyticsSchoolTag(schoolId: string): string {
    return `analytics:school:${schoolId}`;
}

export function getAnalyticsCacheTags(schoolId?: string): string[] {
    if (!schoolId) {
        return [ANALYTICS_TAG];
    }

    return [ANALYTICS_TAG, getAnalyticsSchoolTag(schoolId)];
}

export async function revalidateAnalyticsCache(schoolId?: string): Promise<void> {
    // Redis goes first, because a Next.js refill may read from it.
    const [redis] = await Promise.allSettled([
        withTimeout(
            revalidateRedisAnalyticsCache(schoolId),
            POST_COMMIT_REDIS_TIMEOUT_MS,
            "Analytics Redis invalidation timed out",
        ),
    ]);
    invalidateEach([
        () => {
            if (redis.status === "rejected") throw redis.reason;
        },
        () => updateTag(ANALYTICS_TAG),
        () => updateTag(ANALYTICS_OVERVIEW_TAG),
        () => revalidatePath("/analytics"),
        ...(schoolId ? [() => updateTag(getAnalyticsSchoolTag(schoolId))] : []),
    ]);
}
