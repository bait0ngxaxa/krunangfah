import type { CareReturnContext } from "@/lib/constants/student-routes";
// components/student/activity/ActivityProgressTable/types.ts

import type { RiskLevel } from "@/lib/constants/risk-levels";

/**
 * TypeScript interfaces for ActivityProgressTable components
 */

export interface WorksheetUpload {
    id: string;
    fileName: string;
    fileUrl: string;
    fileType: string;
    fileSize: number;
    uploadedAt: Date;
}

export interface Teacher {
    name: string | null;
    email: string;
    teacher: {
        firstName: string;
        lastName: string;
    } | null;
}

export interface ActivityProgress {
    id: string;
    studentId: string;
    phqResultId: string;
    activityNumber: number;
    status: string;
    worksheetUploads: WorksheetUpload[];
    scheduledDate: Date | null;
    internalProblems: string | null;
    externalProblems: string | null;
    problemType: string | null;
    teacher: Teacher | null;
}

export interface AssessmentPeriod {
    academicYear: number;
    semester: number;
    assessmentRound: number;
}

export interface ActivityProgressTableProps {
    studentId: string;
    phqResultId: string;
    riskLevel: RiskLevel;
    assessmentPeriod: AssessmentPeriod;
    returnContext?: CareReturnContext;
    readOnly?: boolean;
    actionLockedMessage?: string;
}
