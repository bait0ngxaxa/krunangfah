import { getRedisClient } from "@/lib/cache/redis";
import { logError } from "@/lib/utils/logging";
import type { AnalyticsData, SystemAnalyticsOverview, TrendMode } from "./types";
import { isTrendHistoryOrNull } from "./trend-history";
import {
    ANALYTICS_REDIS_GLOBAL_TAG,
    ANALYTICS_REDIS_OVERVIEW_TAG,
    ANALYTICS_REDIS_TTL_SECONDS,
    createCacheKey,
    createSchoolTag,
    createTagVersionKey,
    createUniqueTags,
    createVersionedKeyParts,
} from "./redis-cache-keys";

interface CacheRead<T> {
    data: T | null;
    versionedKeyParts: string[] | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isNumberArray(value: unknown): value is number[] {
    return Array.isArray(value) && value.every((item) => typeof item === "number");
}

function isAcademicTermArray(value: unknown): boolean {
    return (
        Array.isArray(value) &&
        value.every((item) => {
            if (!isRecord(item)) return false;
            return (
                typeof item.id === "string" &&
                typeof item.year === "number" &&
                typeof item.semester === "number"
            );
        })
    );
}

function isRiskLevelSummary(value: unknown): boolean {
    if (!isRecord(value)) return false;
    return (
        typeof value.riskLevel === "string" &&
        typeof value.count === "number" &&
        typeof value.label === "string" &&
        typeof value.color === "string" &&
        typeof value.percentage === "number" &&
        typeof value.referralCount === "number"
    );
}

function isTrendDataPoint(value: unknown): boolean {
    if (!isRecord(value)) return false;
    return (
        typeof value.period === "string" &&
        typeof value.academicYear === "number" &&
        typeof value.semester === "number" &&
        typeof value.round === "number" &&
        typeof value.blue === "number" &&
        typeof value.green === "number" &&
        typeof value.yellow === "number" &&
        typeof value.orange === "number" &&
        typeof value.red === "number"
    );
}

function isActivityProgressByRisk(value: unknown): boolean {
    if (!isRecord(value)) return false;
    return (
        typeof value.riskLevel === "string" &&
        typeof value.label === "string" &&
        typeof value.color === "string" &&
        (value.totalStudents === null || typeof value.totalStudents === "number") &&
        typeof value.noActivity === "number" &&
        typeof value.activity1 === "number" &&
        typeof value.activity2 === "number" &&
        typeof value.activity3 === "number" &&
        typeof value.activity4 === "number" &&
        typeof value.activity5 === "number"
    );
}

function isActivityCompletionSummary(value: unknown): boolean {
    if (!isRecord(value)) return false;
    return (
        typeof value.notStartedStudents === "number" &&
        typeof value.inProgressStudents === "number" &&
        typeof value.completedStudents === "number" &&
        typeof value.requiringActivityStudents === "number" &&
        typeof value.notRequiringActivityStudents === "number"
    );
}

function isGradeRiskData(value: unknown): boolean {
    if (!isRecord(value)) return false;
    return (
        typeof value.grade === "string" &&
        typeof value.red === "number" &&
        typeof value.orange === "number" &&
        typeof value.yellow === "number" &&
        typeof value.green === "number" &&
        typeof value.blue === "number" &&
        typeof value.total === "number"
    );
}

function isHospitalReferralByGrade(value: unknown): boolean {
    if (!isRecord(value)) return false;
    return (
        typeof value.grade === "string" &&
        typeof value.referralCount === "number"
    );
}

function isCoverageCountMismatch(value: unknown): boolean {
    if (!isRecord(value)) return false;
    return (
        typeof value.className === "string" &&
        typeof value.expected === "number" &&
        typeof value.assessed === "number"
    );
}

function isAnalyticsData(value: unknown): value is AnalyticsData {
    if (!isRecord(value)) return false;
    return (
        // null for a multi-term scope or a term without a planned total.
        (value.totalStudents === null ||
            typeof value.totalStudents === "number") &&
        Array.isArray(value.riskLevelSummary) &&
        value.riskLevelSummary.every(isRiskLevelSummary) &&
        typeof value.studentsWithAssessment === "number" &&
        (value.studentsWithoutAssessment === null ||
            typeof value.studentsWithoutAssessment === "number") &&
        (value.screeningCoveragePercent === null ||
            typeof value.screeningCoveragePercent === "number") &&
        Array.isArray(value.coverageCountMismatches) &&
        value.coverageCountMismatches.every(isCoverageCountMismatch) &&
        typeof value.coverageUncountedStudents === "number" &&
        typeof value.selectedAcademicTermExists === "boolean" &&
        isStringArray(value.availableClasses) &&
        isAcademicTermArray(value.availableAcademicTerms) &&
        isAcademicTermArray(value.selectableAcademicTerms) &&
        isNumberArray(value.availableRounds) &&
        (value.currentClass === undefined ||
            typeof value.currentClass === "string") &&
        (value.currentAcademicYear === undefined ||
            typeof value.currentAcademicYear === "number") &&
        (value.currentSemester === undefined ||
            typeof value.currentSemester === "number") &&
        (value.currentRound === undefined ||
            typeof value.currentRound === "number") &&
        Array.isArray(value.trendData) &&
        value.trendData.every(isTrendDataPoint) &&
        isTrendHistoryOrNull(value.trendHistory) &&
        typeof value.activityAnalyticsApplicable === "boolean" &&
        (value.activityAnalyticsApplicable
            ? value.activityAnalyticsRound === 1 &&
              Array.isArray(value.activityProgressByRisk) &&
              value.activityProgressByRisk.every(isActivityProgressByRisk) &&
              isActivityCompletionSummary(value.activityCompletionSummary)
            : value.activityAnalyticsRound === null &&
              value.activityProgressByRisk === null &&
              value.activityCompletionSummary === null) &&
        Array.isArray(value.gradeRiskData) &&
        value.gradeRiskData.every(isGradeRiskData) &&
        Array.isArray(value.hospitalReferralsByGrade) &&
        value.hospitalReferralsByGrade.every(isHospitalReferralByGrade) &&
        typeof value.totalReferrals === "number" &&
        typeof value.legacyClassAttribution === "boolean"
    );
}

function isSystemAnalyticsOverview(value: unknown): value is SystemAnalyticsOverview {
    if (!isRecord(value)) return false;
    return (
        typeof value.totalSchools === "number" &&
        typeof value.totalStudents === "number" &&
        typeof value.studentsWithAssessment === "number" &&
        (value.screeningCoveragePercent === null ||
            typeof value.screeningCoveragePercent === "number") &&
        typeof value.schoolsWithCountMismatch === "number" &&
        typeof value.schoolsWithoutPlannedCounts === "number" &&
        typeof value.academicYearLabel === "string" &&
        isAcademicTermArray(value.availableAcademicTerms) &&
        (value.currentAcademicYear === undefined ||
            typeof value.currentAcademicYear === "number") &&
        (value.currentSemester === undefined ||
            typeof value.currentSemester === "number")
    );
}

async function getJsonCache<T>(
    keyParts: string[],
    tags: string[],
    guard: (value: unknown) => value is T,
): Promise<CacheRead<T>> {
    const client = await getRedisClient();
    if (!client) return { data: null, versionedKeyParts: null };

    try {
        const uniqueTags = createUniqueTags(tags);
        const versionedKeyParts = await createVersionedKeyParts(
            client,
            keyParts,
            uniqueTags,
        );
        const cached = await client.get(createCacheKey(versionedKeyParts));
        if (!cached) return { data: null, versionedKeyParts };

        const parsed: unknown = JSON.parse(cached);
        return { data: guard(parsed) ? parsed : null, versionedKeyParts };
    } catch (error) {
        // Redis is an optional cache. Log the sanitized failure and continue to
        // the authoritative database query instead of failing the read.
        logError("Analytics Redis cache read error:", error);
        return { data: null, versionedKeyParts: null };
    }
}

async function setJsonCache(
    keyParts: string[],
    value: unknown,
    tags: string[],
    versionedKeyParts?: string[] | null,
): Promise<void> {
    const client = await getRedisClient();
    if (!client) return;

    try {
        const uniqueTags = createUniqueTags(tags);
        const effectiveKeyParts =
            versionedKeyParts ??
            (await createVersionedKeyParts(client, keyParts, uniqueTags));
        const cacheKey = createCacheKey(effectiveKeyParts);

        await client.setEx(
            cacheKey,
            ANALYTICS_REDIS_TTL_SECONDS,
            JSON.stringify(value),
        );
        await Promise.all(
            uniqueTags.map(async (tag) => {
                await client.sAdd(tag, cacheKey);
                await client.expire(tag, ANALYTICS_REDIS_TTL_SECONDS);
            }),
        );
    } catch (error) {
        // Cache population is best-effort after authoritative data is loaded.
        logError("Analytics Redis cache write error:", error);
    }
}

async function invalidateTag(tag: string): Promise<void> {
    const client = await getRedisClient();
    if (!client) return;

    try {
        await client.incr(createTagVersionKey(tag));
        const keys = await client.sMembers(tag);
        if (keys.length > 0) {
            await client.del(keys);
        }
        await client.del(tag);
    } catch (error) {
        // Cache invalidation is best-effort; versioned keys and TTL bound staleness.
        logError("Analytics Redis cache invalidate error:", error);
    }
}

export function createAnalyticsRedisKeyParts(input: {
    role: string;
    schoolId?: string;
    targetClass: string;
    academicYearStr: string;
    semesterStr: string;
    roundStr: string;
    trendMode: TrendMode;
}): string[] {
    return [
        "analytics-data",
        "term-options:selectable-v1",
        "activity-scope:round-one-v1",
        // Past-term class filter and grouping follow the class at assessment.
        "class-attribution:assessment-v1",
        // Coverage is capped per class and lists planned-count mismatches;
        // v2: a term without any planned count lists no mismatch.
        "coverage:per-class-v2",
        `role:${input.role}`,
        `school:${input.schoolId ?? "none"}`,
        `class:${input.targetClass || "all"}`,
        `year:${input.academicYearStr || "all"}`,
        `semester:${input.semesterStr || "all"}`,
        `round:${input.roundStr || "all"}`,
        // The history view adds a cross-term trend to the payload.
        "trend-history-v1",
        `trend:${input.trendMode}`,
    ];
}

export function createSystemOverviewRedisKeyParts(input: {
    academicYear?: number;
    semester?: number;
}): string[] {
    return [
        "analytics-system-overview",
        // Coverage is capped per class; null without a planned count.
        // v2: schools that never set a count are apart from "set too low".
        // v3: that count includes partly planned schools.
        "coverage:per-class-v3",
        `year:${input.academicYear ?? "current"}`,
        `semester:${input.semester ?? "current"}`,
    ];
}

export function readRedisCachedAnalyticsData(
    keyParts: string[],
    schoolId?: string,
): Promise<CacheRead<AnalyticsData>> {
    const tags = schoolId ? [createSchoolTag(schoolId)] : [];
    return getJsonCache(keyParts, tags, isAnalyticsData);
}

export async function getRedisCachedAnalyticsData(
    keyParts: string[],
): Promise<AnalyticsData | null> {
    const result = await readRedisCachedAnalyticsData(keyParts);
    return result.data;
}

export function setRedisCachedAnalyticsData(
    keyParts: string[],
    data: AnalyticsData,
    schoolId?: string,
    versionedKeyParts?: string[] | null,
): Promise<void> {
    const tags = schoolId ? [createSchoolTag(schoolId)] : [];
    return setJsonCache(keyParts, data, tags, versionedKeyParts);
}

export function readRedisCachedSystemOverview(
    keyParts: string[],
): Promise<CacheRead<SystemAnalyticsOverview>> {
    return getJsonCache(
        keyParts,
        [ANALYTICS_REDIS_OVERVIEW_TAG],
        isSystemAnalyticsOverview,
    );
}

export async function getRedisCachedSystemOverview(
    keyParts: string[],
): Promise<SystemAnalyticsOverview | null> {
    const result = await readRedisCachedSystemOverview(keyParts);
    return result.data;
}

export function setRedisCachedSystemOverview(
    keyParts: string[],
    data: SystemAnalyticsOverview,
    versionedKeyParts?: string[] | null,
): Promise<void> {
    return setJsonCache(
        keyParts,
        data,
        [ANALYTICS_REDIS_OVERVIEW_TAG],
        versionedKeyParts,
    );
}

export async function revalidateRedisAnalyticsCache(
    schoolId?: string,
): Promise<void> {
    await Promise.all([
        invalidateTag(ANALYTICS_REDIS_GLOBAL_TAG),
        invalidateTag(ANALYTICS_REDIS_OVERVIEW_TAG),
        ...(schoolId ? [invalidateTag(createSchoolTag(schoolId))] : []),
    ]);
}
