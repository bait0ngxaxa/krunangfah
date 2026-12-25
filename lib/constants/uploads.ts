import { join } from "path";

export const UPLOAD_WORKSHEETS_DIR = join(
    process.cwd(),
    ".data",
    "uploads",
    "worksheets",
);

export const UPLOAD_WORKSHEETS_URL_PREFIX = "/api/uploads/worksheets/";

export function buildWorksheetFileUrl(fileName: string): string {
    return `${UPLOAD_WORKSHEETS_URL_PREFIX}${fileName}`;
}

export function extractWorksheetFileName(fileUrl: string): string | null {
    if (!fileUrl.startsWith(UPLOAD_WORKSHEETS_URL_PREFIX)) {
        return null;
    }
    return fileUrl.slice(UPLOAD_WORKSHEETS_URL_PREFIX.length);
}

export function buildWorksheetFilePath(fileName: string): string {
    return join(UPLOAD_WORKSHEETS_DIR, fileName);
}

export type ManagedUploadCategory = "home-visits" | "worksheets";

/** Every upload folder under `.data/uploads`. The folder name is the category. */
export const MANAGED_UPLOAD_LOCATIONS: readonly {
    readonly category: ManagedUploadCategory;
    readonly urlPrefix: string;
}[] = [
    { category: "home-visits", urlPrefix: "/api/uploads/home-visits/" },
    { category: "worksheets", urlPrefix: UPLOAD_WORKSHEETS_URL_PREFIX },
];

export interface ManagedUploadTarget {
    category: ManagedUploadCategory;
    fileName: string;
}

/** Maps a stored URL to one file directly inside a managed folder, or null. */
export function parseManagedUploadUrl(fileUrl: string): ManagedUploadTarget | null {
    const location = MANAGED_UPLOAD_LOCATIONS.find(({ urlPrefix }) =>
        fileUrl.startsWith(urlPrefix),
    );
    if (!location) return null;

    const fileName = fileUrl.slice(location.urlPrefix.length);
    if (
        !fileName ||
        fileName === "." ||
        fileName === ".." ||
        fileName.includes("/") ||
        fileName.includes("\\") ||
        fileName.includes("\0")
    ) {
        return null;
    }
    return { category: location.category, fileName };
}
