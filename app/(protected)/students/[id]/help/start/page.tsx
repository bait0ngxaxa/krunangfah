import { getStudentDetail } from "@/lib/actions/student/main";
import {
    getActivityProgress,
    initializeActivityProgress,
} from "@/lib/actions/activity";
import { redirect, notFound } from "next/navigation";
import { ActivityWorkspace } from "@/components/activity/ActivityWorkspace/ActivityWorkspace";
import { ActivitySequenceComplete } from "@/components/activity/ActivitySequenceComplete";
import { requireAuth } from "@/lib/auth/session";
import {
    readCareReturnContext,
    type CareSearchParams,
    studentHelpRoute,
    studentRoute,
} from "@/lib/constants/student-routes";
import {
    getLatestPhqResult,
    getRequestedOrLatestPhqResult,
} from "@/lib/utils/phq-result-selection";
import { canStudentPerformActions } from "@/lib/constants/student-status";
import {
    canGenerateActivitiesForAssessmentRound,
    getActivitySequenceSummary,
} from "@/lib/actions/activity/constants";
import { formatAcademicYear } from "@/lib/utils/academic-year";
import { QueryErrorState } from "@/components/ui/QueryErrorState";

interface PageProps {
    params: Promise<{ id: string }>;
    searchParams: Promise<CareSearchParams>;
}

export default async function ActivityStartPage({
    params,
    searchParams,
}: PageProps) {
    const { id: studentId } = await params;
    const raw = await searchParams;
    const context = readCareReturnContext(raw);
    const { phqResultId } = raw;

    // Activity workspace is teacher-facing; system_admin is read-only.
    const session = await requireAuth();
    if (Array.isArray(phqResultId)) {
        redirect(studentRoute(studentId, context));
    }
    if (session.user.role === "system_admin") {
        redirect(studentRoute(studentId, context));
    }

    const student = await getStudentDetail(studentId);

    if (!student) {
        notFound();
    }

    // Use requested PHQ result when present; fallback to latest.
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

    // Round 2 is the terminal assessment and has no activity workflow.
    if (
        !canGenerateActivitiesForAssessmentRound(
            latestResult.assessmentRound,
        )
    ) {
        redirect(studentHelpRoute(studentId, context));
    }

    const riskLevel = latestResult.riskLevel;

    // Activity flow exists only for orange/yellow/green.
    if (!["orange", "yellow", "green"].includes(riskLevel)) {
        redirect(studentHelpRoute(studentId, context));
    }

    let progressResult = await getActivityProgress(
        studentId,
        latestResult.id,
    );

    if (progressResult.status === "transient_error") {
        return (
            <QueryErrorState
                requestId={progressResult.requestId}
                message={progressResult.message}
            />
        );
    }
    if (
        progressResult.status === "forbidden" ||
        progressResult.status === "not_found"
    ) {
        redirect(studentHelpRoute(studentId, context));
    }

    // First access initializes sequence records for this PHQ result.
    if (progressResult.status === "empty") {
        await initializeActivityProgress(studentId, latestResult.id);
        progressResult = await getActivityProgress(studentId, latestResult.id);
        if (progressResult.status === "transient_error") {
            return (
                <QueryErrorState
                    requestId={progressResult.requestId}
                    message={progressResult.message}
                />
            );
        }
        if (
            progressResult.status === "forbidden" ||
            progressResult.status === "not_found"
        ) {
            redirect(studentHelpRoute(studentId, context));
        }
    }

    const activityProgress = progressResult.data;
    const activitySummary = getActivitySequenceSummary(
        riskLevel,
        activityProgress,
    );

    if (activitySummary.isComplete) {
        return (
            <ActivitySequenceComplete
                returnContext={context}
                studentId={studentId}
                studentName={`${student.firstName} ${student.lastName}`}
                assessmentPeriodLabel={formatAcademicYear(
                    latestResult.academicYear.year,
                    latestResult.academicYear.semester,
                    "long",
                )}
                completedCount={activitySummary.completedCount}
            />
        );
    }

    return (
        <ActivityWorkspace
            returnContext={context}
            studentId={studentId}
            studentName={`${student.firstName} ${student.lastName}`}
            riskLevel={riskLevel as "orange" | "yellow" | "green"}
            activityProgress={activityProgress}
            phqResultId={latestResult.id}
        />
    );
}
