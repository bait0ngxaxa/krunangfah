// @vitest-environment jsdom

import { useState, type ReactElement } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityWorkspace } from "@/components/activity/ActivityWorkspace/ActivityWorkspace";
import { HomeVisitPhotoUploader } from "@/components/student/home-visit/HomeVisitPhotoUploader";
import { uploadWorksheet } from "@/lib/actions/activity";
import { uploadHomeVisitPhoto } from "@/lib/actions/home-visit-photo.actions";
import type { HomeVisitPhotoData } from "@/lib/actions/home-visit.actions";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";

const { refresh, toastError, toastSuccess } = vi.hoisted(() => ({
    refresh: vi.fn(), toastError: vi.fn(), toastSuccess: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError, info: vi.fn() } }));
vi.mock("@/lib/actions/activity", () => ({
    confirmActivityComplete: vi.fn(), deleteWorksheetUpload: vi.fn(),
    updateTeacherNotes: vi.fn(), uploadWorksheet: vi.fn(),
}));
vi.mock("@/lib/actions/activity/mutations", () => ({ updateScheduledDate: vi.fn() }));
vi.mock("@/lib/actions/home-visit-photo.actions", () => ({
    uploadHomeVisitPhoto: vi.fn(), deleteHomeVisitPhoto: vi.fn(),
}));
vi.mock("@/lib/utils/image-compression", () => ({ compressImage: async (file: File) => file }));
// Failures are not repeated automatically, so tests control each attempt.
const { automaticRetry } = vi.hoisted(() => ({ automaticRetry: { enabled: false } }));
vi.mock("@/lib/utils/upload-retry", async (importOriginal) => {
    const { retryUpload } = await importOriginal<typeof import("@/lib/utils/upload-retry")>();
    return {
        retryUpload: ((operation, onRetry) =>
            automaticRetry.enabled ? retryUpload(operation, onRetry) : operation()) as typeof retryUpload,
    };
});

const { unconfirmed } = ERROR_MESSAGES.upload;
const UNCONFIRMED = {
    success: false, message: unconfirmed, error: "UPLOAD_UNCONFIRMED" as const, retryable: true,
};
const DELETED = {
    success: false, message: ERROR_MESSAGES.upload.requestDeleted, error: "UPLOAD_REQUEST_DELETED" as const,
    retryable: false, refreshRequired: true,
};
const picture = (name: string): File => new File(["synthetic"], name, { type: "image/png" });
const requestIds = (action: typeof uploadWorksheet | typeof uploadHomeVisitPhoto): unknown[] =>
    vi.mocked(action).mock.calls.map(([, form]) => form.get("uploadRequestId"));
const choose = async (input: Element, file: File): Promise<void> =>
    act(async () => { fireEvent.change(input, { target: { files: [file] } }); });
const press = async (name: string): Promise<void> => {
    const target = screen.getByRole("button", { name });
    await act(async () => {
        fireEvent.click(target);
        fireEvent.click(target);
    });
};

beforeEach(() => {
    automaticRetry.enabled = false;
    vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.resetAllMocks();
});

describe("worksheet upload", () => {
    const RETRY = "ลองอัปโหลดไฟล์เดิมอีกครั้ง";
    async function chooseWorksheet(name: string): Promise<void> {
        fireEvent.click(screen.getByRole("button", { name: /อัปโหลดใบงานที่ 1/ }));
        const [input] = vi.mocked(HTMLInputElement.prototype.click).mock.contexts.slice(-1);
        await choose(input as unknown as Element, picture(name));
    }
    beforeEach(() => {
        render(<ActivityWorkspace studentId="student" studentName="นักเรียนทดสอบ" riskLevel="orange" phqResultId="phq"
            activityProgress={[{
                id: "progress", activityNumber: 1, status: "in_progress",
                teacherNotes: null, scheduledDate: null, worksheetUploads: [],
            }]} />);
    });

    it.each([
        ["the server cannot confirm the commit",
            () => vi.mocked(uploadWorksheet).mockResolvedValueOnce({ ...UNCONFIRMED, refreshRequired: true })],
        ["the response is lost",
            () => vi.mocked(uploadWorksheet).mockRejectedValueOnce(new Error("Failed to fetch"))],
    ])("refreshes the list and retries the same request when %s", async (_name, arrange) => {
        arrange();
        await chooseWorksheet("first.png");
        expect(toastError).toHaveBeenCalledExactlyOnceWith(unconfirmed);
        expect(refresh).toHaveBeenCalledOnce();

        vi.mocked(uploadWorksheet).mockResolvedValueOnce({ success: true, message: "สำเร็จ" });
        await press(RETRY);
        const [first, ...later] = requestIds(uploadWorksheet);
        expect(later).toEqual([first]);
        expect(toastSuccess).toHaveBeenCalledOnce();
        expect(screen.queryByRole("button", { name: RETRY })).toBeNull();
    });

    it("drops a deleted request and lets the same file be chosen again", async () => {
        vi.mocked(uploadWorksheet).mockResolvedValueOnce(UNCONFIRMED);
        await chooseWorksheet("first.png");
        automaticRetry.enabled = true;
        vi.mocked(uploadWorksheet).mockResolvedValue(DELETED);
        await press(RETRY);
        expect(uploadWorksheet).toHaveBeenCalledTimes(2);
        expect(toastError).toHaveBeenLastCalledWith(DELETED.message);
        expect(toastSuccess).not.toHaveBeenCalled();
        expect(refresh).toHaveBeenCalledOnce();
        expect(screen.queryByRole("button", { name: RETRY })).toBeNull();

        await chooseWorksheet("first.png");
        const [first, retry, fresh] = requestIds(uploadWorksheet);
        expect(retry).toBe(first);
        expect(fresh).not.toBe(first);
    });

    it("gives a newly chosen file its own request", async () => {
        vi.mocked(uploadWorksheet).mockResolvedValue(UNCONFIRMED);
        await chooseWorksheet("first.png");
        await chooseWorksheet("second.png");
        const [first, second] = requestIds(uploadWorksheet);
        expect(second).toBeTruthy();
        expect(second).not.toBe(first);
    });
});

describe("home visit photo upload", () => {
    const RETRY = "ลองอัปโหลดรูปเดิมอีกครั้ง";
    const saved: HomeVisitPhotoData = {
        id: "photo", fileName: "first.png", fileUrl: "/fixture.png", fileType: "image/png", fileSize: 9,
    };
    let show: (photos: HomeVisitPhotoData[]) => void;
    function Uploader(): ReactElement {
        const [photos, setPhotos] = useState<HomeVisitPhotoData[]>([]);
        show = setPhotos;
        return <HomeVisitPhotoUploader homeVisitId="visit" photos={photos} onPhotosChange={setPhotos} />;
    }

    it("drops a deleted request and lets the same file be chosen again", async () => {
        const { container } = render(<Uploader />);
        const input = container.querySelector("input[type=file]");
        if (!input) throw new Error("Photo picker missing");
        vi.mocked(uploadHomeVisitPhoto).mockResolvedValueOnce(UNCONFIRMED);
        await choose(input, picture("first.png"));
        automaticRetry.enabled = true;
        vi.mocked(uploadHomeVisitPhoto).mockResolvedValue(DELETED);
        await press(RETRY);
        expect(uploadHomeVisitPhoto).toHaveBeenCalledTimes(2);
        expect(screen.getByRole("alert").textContent).toBe(DELETED.message);
        expect(toastSuccess).not.toHaveBeenCalled();
        expect(refresh).toHaveBeenCalledOnce();
        expect(screen.queryByRole("button", { name: RETRY })).toBeNull();
        expect(screen.queryAllByRole("img", { name: "first.png" })).toEqual([]);

        await choose(input, picture("first.png"));
        const [first, retry, fresh] = requestIds(uploadHomeVisitPhoto);
        expect(retry).toBe(first);
        expect(fresh).not.toBe(first);
    });

    it("recovers a photo that the list already shows without duplicating it", async () => {
        const { container } = render(<Uploader />);
        const input = container.querySelector("input[type=file]");
        if (!input) throw new Error("Photo picker missing");
        vi.mocked(uploadHomeVisitPhoto).mockResolvedValueOnce(UNCONFIRMED);
        await choose(input, picture("first.png"));
        expect(screen.getByRole("alert").textContent).toBe(unconfirmed);

        act(() => show([saved]));
        vi.mocked(uploadHomeVisitPhoto).mockResolvedValueOnce({
            success: true, message: "สำเร็จ", photo: { id: "photo", fileName: "first.png", fileUrl: "/fixture.png" },
        });
        await press(RETRY);
        const [first, ...later] = requestIds(uploadHomeVisitPhoto);
        expect(later).toEqual([first]);
        expect(screen.getAllByRole("img", { name: "first.png" })).toHaveLength(1);

        vi.mocked(uploadHomeVisitPhoto).mockResolvedValueOnce(UNCONFIRMED);
        await choose(input, picture("second.png"));
        expect(requestIds(uploadHomeVisitPhoto)[2]).not.toBe(first);
    });
});
