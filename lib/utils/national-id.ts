export const NATIONAL_ID_ERROR_MESSAGE =
    "ระบุเลขประจำตัวประชาชน 13 หลัก หรือ G ตามด้วยตัวเลข 12 หลัก";

export const NATIONAL_ID_PATTERN = /^(?:[0-9]{13}|G[0-9]{12})$/;
export const NATIONAL_ID_MAX_LENGTH = 13;

const NATIONAL_ID_INPUT_PATTERN = /^(?:[0-9]{0,13}|G[0-9]{0,12})$/;
const LEGACY_G_CODE_PATTERN = /^G[0-9]{13}$/;
const REDACTED_IDENTIFIER = "[เลขประจำตัว]";
// Include one-digit-short G-Codes while leaving shorter ordinary codes visible.
const REDACTABLE_IDENTIFIER_PATTERN = /^(?:[0-9]{13,}|G[0-9]{11,})$/;

export function normalizeNationalId(value: string): string {
    return value.replace(/[-\s]/g, "").replace(/^g/, "G");
}

export function normalizeOptionalNationalId(
    value: string | null | undefined,
): string | null {
    return normalizeImportNationalId(value);
}

export function normalizeImportNationalId(
    value: string | null | undefined,
): string | null {
    if (value === null || value === undefined || value.trim() === "") return null;
    return normalizeNationalId(value);
}

export function isValidNationalId(value: string): boolean {
    return NATIONAL_ID_PATTERN.test(value);
}

export function normalizeNationalIdInput(value: string): string | null {
    const normalized = normalizeNationalId(value);
    if (normalized === "" && value.trim() !== "") return null;
    return normalized.length <= NATIONAL_ID_MAX_LENGTH && NATIONAL_ID_INPUT_PATTERN.test(normalized)
        ? normalized : null;
}

export function isValidNationalIdPaste(
    input: Pick<HTMLInputElement, "value" | "selectionStart" | "selectionEnd">,
    text: string,
): boolean {
    const { value, selectionStart, selectionEnd } = input;
    const start = selectionStart ?? value.length;
    const end = selectionEnd ?? start;
    return normalizeNationalIdInput(value.slice(0, start) + text + value.slice(end)) !== null;
}

export function maskNationalId(nationalId: string | null): string | null {
    if (nationalId === null) return null;
    if (!isValidNationalId(nationalId) && !LEGACY_G_CODE_PATTERN.test(nationalId)) return REDACTED_IDENTIFIER;
    const prefix = nationalId.startsWith("G") ? "G" : "";
    return `${prefix}${"*".repeat(nationalId.length - prefix.length - 4)}${nationalId.slice(-4)}`;
}

export function redactNationalIds(value: string): string {
    // A separated G prefix must start outside an ASCII word, such as the final g in "log".
    return value.replace(/(?:[Gg][0-9]|(?<![A-Za-z0-9_])[Gg][-\s]*[0-9]|[0-9])[0-9\s-]*/g, (match) => {
        const normalized = normalizeNationalId(match);
        if (!REDACTABLE_IDENTIFIER_PATTERN.test(normalized)) return match;
        const end = match.lastIndexOf(normalized.slice(-1)) + 1;
        return `${maskNationalId(normalized) ?? REDACTED_IDENTIFIER}${match.slice(end)}`;
    });
}
