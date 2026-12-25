import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
    uploadWorksheet,
    deleteWorksheetUpload,
} from "@/lib/actions/activity";
import { useActivityCompletion } from "./useActivityCompletion";
import { useTeacherNotesDraft } from "./useTeacherNotesDraft";
import { getWorkspaceKey } from "./workspace-key";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { compressImage } from "@/lib/utils/image-compression";
import {
    IMAGE_FILE_INPUT_ACCEPT,
    MAX_IMAGE_UPLOAD_INPUT_SIZE,
    MAX_IMAGE_UPLOAD_INPUT_SIZE_MB,
} from "@/lib/constants/image-upload";
import {
    ACTIVITIES,
    getWorksheetActivityIndices,
    getWorkspaceColorConfig,
} from "./constants";
import {
    UPLOAD_ACTION_TIMEOUT_MS,
    withTimeout,
} from "@/lib/utils/with-timeout";
import { retryUpload } from "@/lib/utils/upload-retry";
import type {
    ActivityWorkspaceProps,
    UseActivityWorkspaceReturn,
    PreviewFile,
} from "./types";

interface PendingWorksheetUpload {
    progressId: string;
    file: File;
    requestId: string;
}

/**
 * Custom hook for managing ActivityWorkspace state and logic
 */
export function useActivityWorkspace({
    studentId,
    riskLevel,
    activityProgress,
    phqResultId,
    returnContext,
}: Pick<
    ActivityWorkspaceProps,
    "studentId" | "riskLevel" | "activityProgress" | "phqResultId" | "returnContext"
>): UseActivityWorkspaceReturn {
    const router = useRouter();

    // State
    const worksheetLock = useRef(false);
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const [uploading, setUploading] = useState<string | null>(null);
    const [pendingUpload, setPendingUpload] =
        useState<PendingWorksheetUpload | null>(null);
    const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);

    // Computed values
    const config = getWorkspaceColorConfig(riskLevel);
    const activityNumbers = getWorksheetActivityIndices(riskLevel);
    const activities = activityNumbers
        .map((num) => ACTIVITIES.find((a) => a.number === num))
        .filter((a): a is NonNullable<typeof a> => a !== undefined);

    const currentProgress = activityProgress.find(
        (p) => p.status !== "completed",
    );
    const currentActivityNumber =
        currentProgress?.activityNumber || activityNumbers[0];
    const currentActivity = ACTIVITIES.find(
        (a) => a.number === currentActivityNumber,
    );

    const workspaceKey = getWorkspaceKey({ studentId, phqResultId, returnContext });
    const completion = useActivityCompletion({
        workspaceKey,
        studentId,
        phqResultId,
        returnContext,
        activityProgress,
        currentProgress,
        notes: useTeacherNotesDraft(currentProgress, workspaceKey),
        worksheetLockRef: worksheetLock,
    });

    const handleUpload = async (
        progressId: string,
        file: File,
        requestId = crypto.randomUUID(),
    ): Promise<void> => {
        if (worksheetLock.current) return;

        if (file.size > MAX_IMAGE_UPLOAD_INPUT_SIZE) {
            toast.error(
                `ไฟล์ต้นฉบับใหญ่เกินไป (สูงสุด ${MAX_IMAGE_UPLOAD_INPUT_SIZE_MB}MB)`,
            );
            return;
        }

        worksheetLock.current = true;
        setUploading(progressId);
        try {
            const processedFile = await compressImage(file);
            if (!mounted.current) return;

            const formData = new FormData();
            formData.append("file", processedFile);
            formData.append("uploadRequestId", requestId);

            const result = await retryUpload(
                () =>
                    withTimeout(
                        uploadWorksheet(progressId, formData),
                        UPLOAD_ACTION_TIMEOUT_MS,
                        "กำลังตรวจสอบสถานะการอัปโหลด",
                    ),
                ({ attempt, maxAttempts }) => {
                    toast.info(`กำลังลองอัปโหลดอีกครั้ง (${attempt}/${maxAttempts})`);
                },
            );

            if (!mounted.current) return;
            if (result.success) {
                setPendingUpload(null);
                toast.success("อัปโหลดใบงานสำเร็จ");
                router.refresh();
            } else {
                setPendingUpload(
                    result.retryable ? { progressId, file, requestId } : null,
                );
                toast.error(result.message || "เกิดข้อผิดพลาดในการอัปโหลด");
                if (result.refreshRequired) router.refresh();
            }
        } catch {
            // The response was lost, so the worksheet may already be saved.
            if (!mounted.current) return;
            setPendingUpload({ progressId, file, requestId });
            toast.error(ERROR_MESSAGES.upload.unconfirmed);
            router.refresh();
        } finally {
            worksheetLock.current = false;
            setUploading(null);
        }
    };

    const handleRetryUpload = async (): Promise<void> => {
        if (!pendingUpload || uploading) {
            return;
        }

        await handleUpload(
            pendingUpload.progressId,
            pendingUpload.file,
            pendingUpload.requestId,
        );
    };

    const handleFileSelect = (progressId: string): void => {
        if (worksheetLock.current) return;

        const input = document.createElement("input");
        input.type = "file";
        input.accept = IMAGE_FILE_INPUT_ACCEPT;
        input.onchange = (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (file && !worksheetLock.current && mounted.current) {
                setPendingUpload(null);
                handleUpload(progressId, file);
            }
        };
        input.click();
    };

    const handleDeleteUpload = async (uploadId: string): Promise<string | null> => {
        if (worksheetLock.current) return "กรุณารอให้การทำรายการเสร็จสิ้น";
        worksheetLock.current = true;
        try {
            const result = await deleteWorksheetUpload(uploadId);
            if (result.success) {
                toast.success(result.message);
                router.refresh();
                return null;
            }
            toast.error(result.message);
            return result.message;
        } catch {
            toast.error("เกิดข้อผิดพลาดในการลบไฟล์");
            return "เกิดข้อผิดพลาดในการลบไฟล์";
        } finally {
            worksheetLock.current = false;
        }
    };

    return {
        // State
        uploading,
        canRetryUpload: pendingUpload !== null,
        previewFile,
        setPreviewFile,
        completion,

        // Computed values
        config,
        activityNumbers,
        activities,
        currentProgress,
        currentActivityNumber,
        currentActivity,

        // Handlers
        handleFileSelect,
        handleRetryUpload,
        handleDeleteUpload,
    };
}
