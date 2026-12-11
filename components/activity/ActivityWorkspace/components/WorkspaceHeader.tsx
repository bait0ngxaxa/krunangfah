import { BrandIcon } from "@/components/ui/BrandIcon";
import type { ReactElement } from "react";
import type { CareReturnContext } from "@/lib/constants/student-routes";
import { BackButton } from "@/components/ui/BackButton";
import { studentRoute } from "@/lib/constants/student-routes";

interface WorkspaceHeaderProps {
    studentId: string;
    returnContext?: CareReturnContext;
    studentName: string;
    activityTitle: string;
    config: {
        gradient: string;
        bg: string;
        text: string;
        textColor: string;
        borderColor: string;
        glowBg: string;
        separatorColor: string;
    };
}

/**
 * Header section with back button and activity info
 */
export function WorkspaceHeader({
    studentId,
    returnContext,
    studentName,
    activityTitle,
    config,
}: WorkspaceHeaderProps): ReactElement {
    return (
        <>
            <BackButton
                href={studentRoute(studentId, returnContext)}
                label="กลับหน้าข้อมูลนักเรียน"
            />

            {/* Activity Header */}
            <div className="text-center mb-10">
                <BrandIcon name="worksheet" variant="brand" size={40} className="mx-auto mb-6" />

                <h1 className="text-3xl md:text-4xl font-bold text-heading mb-3">
                    {activityTitle}
                </h1>

                <div
                    className={`inline-flex items-center gap-2 rounded-full border bg-surface/90 px-4 py-2 shadow-sm ${config.borderColor}`}
                >
                    <span className="font-bold text-body">
                        {studentName}
                    </span>
                    <span className={config.separatorColor}>•</span>
                    <span className={`${config.textColor} font-medium`}>
                        {config.text}
                    </span>
                </div>
            </div>
        </>
    );
}
