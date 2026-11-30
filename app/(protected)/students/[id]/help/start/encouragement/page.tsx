import { getStudentDetail } from "@/lib/actions/student/main";
import { redirect, notFound } from "next/navigation";
import { EncouragementPage } from "@/components/activity/EncouragementPage";
import { requireAuth } from "@/lib/auth/session";
import { readCareReturnContext, type CareSearchParams, studentHelpRoute, studentRoute } from "@/lib/constants/student-routes";
import {
    getLatestPhqResult,
    getRequestedOrLatestPhqResult,
} from "@/lib/utils/phq-result-selection";
import { getWorksheetActivityIndices } from "@/components/activity/ActivityWorkspace/constants";
import { canStudentPerformActions } from "@/lib/constants/student-status";
import { canGenerateActivitiesForAssessmentRound } from "@/lib/actions/activity/constants";

interface PageProps {
    params: Promise<{ id: string }>;
    searchParams: Promise<CareSearchParams>;
}

function parseActivityNumber(activityValue?: string): number {
    const parsed = Number.parseInt(activityValue ?? "", 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1;
}

export default async function EncouragementRoute({
    params,
    searchParams,
}: PageProps) {
    const { id: studentId } = await params;
    const raw = await searchParams;
    const context = readCareReturnContext(raw);
    const {
        type: problemType,
        activity: activityParam,
        phqResultId,
    } = raw;

    // Encouragement flow is teacher-facing; system_admin is read-only.
    const session = await requireAuth();
    if (Array.isArray(phqResultId) || Array.isArray(activityParam) || Array.isArray(problemType)) {
        redirect(studentRoute(studentId, context));
    }
    if (session.user.role === "system_admin") {
        redirect(studentRoute(studentId, context));
    }

    const student = await getStudentDetail(studentId);

    if (!student) {
        notFound();
    }

    const activePhqResult = getLatestPhqResult(student.phqResults);
    const latestResult = getRequestedOrLatestPhqResult(
        student.phqResults,
        phqResultId,
    );

    if (!latestResult) {
        redirect(studentRoute(studentId, context));
    }

    if (activePhqResult?.id !== latestResult.id) {
        redirect(studentHelpRoute(studentId, context));
    }
    if (session.user.role === "class_teacher" && Boolean(student.referral)) {
        redirect(studentHelpRoute(studentId, context));
    }
    if (!canStudentPerformActions(student.status)) {
        redirect(studentHelpRoute(studentId, context));
    }

    if (
        !canGenerateActivitiesForAssessmentRound(
            latestResult.assessmentRound,
        )
    ) {
        redirect(studentRoute(studentId, context));
    }

    const riskLevel = latestResult.riskLevel;

    // Encouragement step exists only for orange/yellow/green.
    if (!["orange", "yellow", "green"].includes(riskLevel)) {
        redirect(studentHelpRoute(studentId, context));
    }

    // Fallback to internal when query is missing/invalid.
    const validProblemType =
        problemType === "external" ? "external" : "internal";

    // Default activity number to 1 when query is missing.
    const activityNumber = parseActivityNumber(activityParam);
    const allowedActivities = getWorksheetActivityIndices(
        riskLevel as "orange" | "yellow" | "green",
    );
    if (!allowedActivities.includes(activityNumber)) {
        redirect(studentHelpRoute(studentId, context));
    }

    // Include period label for completion summary card.
    const academicYear = latestResult.academicYear;
    const assessmentPeriodLabel = academicYear
        ? `ปีการศึกษา ${academicYear.year} เทอม ${academicYear.semester} ครั้งที่ ${latestResult.assessmentRound}`
        : undefined;

    return (
        <EncouragementPage
            studentId={studentId}
            studentName={`${student.firstName} ${student.lastName}`}
            problemType={validProblemType}
            riskLevel={riskLevel as "orange" | "yellow" | "green"}
            activityNumber={activityNumber}
            assessmentPeriodLabel={assessmentPeriodLabel}
        />
    );
}
