// Activity-related type definitions
import type { ActivityProgress } from "@prisma/client";

export interface ActivityProgressData {
    id: string;
    studentId: string;
    phqResultId: string;
    activityNumber: number;
    status: string;
    worksheets: {
        id: string;
        worksheetNumber: number;
        filePath: string;
        uploadedAt: Date;
    }[];
    internalProblems: string | null;
    externalProblems: string | null;
    problemType: string | null;
    scheduledDate: Date | null;
    teacherId: string | null;
    teacherNotes: string | null;
    createdAt: Date;
    updatedAt: Date;
}

export interface UploadWorksheetResult {
    success: boolean;
    message: string;
    worksheet?: {
        id: string;
        worksheetNumber: number;
        filePath: string;
    };
    error?:
        | "UPLOAD_UNAUTHORIZED"
        | "UPLOAD_FILE_MISSING"
        | "UPLOAD_FILE_TOO_LARGE"
        | "UPLOAD_INVALID_EXTENSION"
        | "UPLOAD_SIGNATURE_MISMATCH"
        | "UPLOAD_ACTIVITY_NOT_FOUND"
        | "UPLOAD_ACCESS_DENIED"
        | "UPLOAD_IN_PROGRESS"
        | "UPLOAD_IMAGE_COMPRESSION_FAILED"
        | "UPLOAD_FILE_WRITE_FAILED"
        | "UPLOAD_DB_FAILED"
        | "UPLOAD_UNCONFIRMED"
        | "UPLOAD_REQUEST_ID_INVALID"
        | "UPLOAD_REQUEST_DELETED"
        | "UPLOAD_ACTIVITY_LOCKED"
        | "UPLOAD_ACTIVITY_COMPLETED"
        | "UPLOAD_LIMIT_REACHED"
        | "UPLOAD_UNKNOWN_ERROR";
    retryable?: boolean;
    /** The activity changed since the page loaded; the client should resync. */
    refreshRequired?: boolean;
    uploadedCount?: number;
    requiredCount?: number;
    allUploaded?: boolean;
    activityNumber?: number;
}

export interface SubmitAssessmentData {
    internalProblems: string;
    externalProblems: string;
    problemType: "internal" | "external";
}

/** Another writer changed the record after this edit began; nothing was saved. */
export interface StaleActivityEdit<TLatest> {
    success: false;
    code: "STALE_DATA";
    error: string;
    latest: TLatest;
}

interface ActivityEditRejection {
    success: false;
    code?: never;
    error: string;
    /** The activity changed since the page loaded; the client should resync. */
    refreshRequired?: boolean;
}

export interface SavedAssessment {
    internalProblems: string | null;
    externalProblems: string | null;
    problemType: "internal" | "external" | null;
    /** Record version as an ISO timestamp. */
    updatedAt: string;
}

export type SubmitAssessmentResult =
    | { success: true }
    | ActivityEditRejection
    | StaleActivityEdit<SavedAssessment>;

export type UpdateTeacherNotesResult =
    | { success: true; data: ActivityProgress }
    | ActivityEditRejection
    | StaleActivityEdit<{ teacherNotes: string | null }>;

export interface SavedSchedule {
    /** Exact saved time as an ISO timestamp, used as the next edit's baseline. */
    scheduledDate: string | null;
}

export type UpdateScheduledDateResult =
    | { success: true }
    | ActivityEditRejection
    | StaleActivityEdit<SavedSchedule>;

export interface ScheduleActivityData {
    scheduledDate: Date;
    teacherId: string;
    teacherNotes?: string;
}
