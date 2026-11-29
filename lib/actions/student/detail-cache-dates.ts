import type { getStudentDetailQuery } from "./queries";

type StudentDetail = NonNullable<Awaited<ReturnType<typeof getStudentDetailQuery>>>;
type PhqResult = StudentDetail["phqResults"][number];
type Referral = NonNullable<StudentDetail["referral"]>;
type ReferralHistory = StudentDetail["referralHistory"][number];

// Next.js returns the callback value on a miss and its JSON representation on a hit.
type CacheRead<T> = {
    [Key in keyof T]: Date extends T[Key] ? T[Key] | string : T[Key];
};

export type StudentDetailCacheRead = CacheRead<
    Omit<StudentDetail, "phqResults" | "referral" | "referralHistory">
> & {
    phqResults: (CacheRead<Omit<PhqResult, "academicYear">> & {
        academicYear: CacheRead<PhqResult["academicYear"]>;
    })[];
    referral: CacheRead<Referral> | null;
    referralHistory: CacheRead<ReferralHistory>[];
};

function readDate(value: Date | string, field: string): Date {
    if (value instanceof Date && Number.isFinite(value.getTime())) return value;
    if (typeof value === "string") {
        const date = new Date(value);
        // Require the exact representation emitted by Date.toJSON(), including its UTC offset.
        if (Number.isFinite(date.getTime()) && date.toISOString() === value) return date;
    }
    throw new TypeError(`Invalid student detail cache timestamp: ${field}`);
}

function readNullableDate(value: Date | string | null, field: string): Date | null {
    return value === null ? null : readDate(value, field);
}

type ReferralDates = Pick<Referral, "createdAt" | "updatedAt" | "revokedAt" | "closedAt">;

function readReferralDates(referral: CacheRead<ReferralDates>): ReferralDates {
    return {
        createdAt: readDate(referral.createdAt, "referral.createdAt"),
        updatedAt: readDate(referral.updatedAt, "referral.updatedAt"),
        revokedAt: readNullableDate(referral.revokedAt, "referral.revokedAt"),
        closedAt: readNullableDate(referral.closedAt, "referral.closedAt"),
    };
}

export function restoreStudentDetailDates(student: StudentDetailCacheRead): StudentDetail {
    return {
        ...student,
        createdAt: readDate(student.createdAt, "student.createdAt"),
        updatedAt: readDate(student.updatedAt, "student.updatedAt"),
        statusChangedAt: readNullableDate(student.statusChangedAt, "student.statusChangedAt"),
        leftAt: readNullableDate(student.leftAt, "student.leftAt"),
        disabledAt: readNullableDate(student.disabledAt, "student.disabledAt"),
        restoredAt: readNullableDate(student.restoredAt, "student.restoredAt"),
        testDataMarkedAt: readNullableDate(student.testDataMarkedAt, "student.testDataMarkedAt"),
        phqResults: student.phqResults.map((phq) => ({
            ...phq,
            createdAt: readDate(phq.createdAt, "phqResult.createdAt"),
            updatedAt: readDate(phq.updatedAt, "phqResult.updatedAt"),
            academicYear: {
                ...phq.academicYear,
                startDate: readDate(phq.academicYear.startDate, "academicYear.startDate"),
                endDate: readDate(phq.academicYear.endDate, "academicYear.endDate"),
                createdAt: readDate(phq.academicYear.createdAt, "academicYear.createdAt"),
                updatedAt: readDate(phq.academicYear.updatedAt, "academicYear.updatedAt"),
            },
        })),
        referral: student.referral === null
            ? null
            : { ...student.referral, ...readReferralDates(student.referral) },
        referralHistory: student.referralHistory.map((referral) => ({
            ...referral,
            ...readReferralDates(referral),
        })),
    };
}
