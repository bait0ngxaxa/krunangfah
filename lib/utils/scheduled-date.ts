import { getBangkokDateParts } from "@/lib/utils/academic-year";

/**
 * Exact saved time as an ISO timestamp. This is the concurrency baseline, so it
 * keeps the time of day: completion can store a worksheet's upload time.
 */
export function toScheduledDateBaseline(date: Date | string | null): string | null {
    return date === null ? null : new Date(date).toISOString();
}

/** The Thai calendar day of a saved time, as a date input's YYYY-MM-DD value. */
export function toScheduledDateInputValue(date: Date | string | null): string {
    if (date === null) return "";
    const { year, monthIndex, day } = getBangkokDateParts(new Date(date));
    return [
        String(year).padStart(4, "0"),
        String(monthIndex + 1).padStart(2, "0"),
        String(day).padStart(2, "0"),
    ].join("-");
}

/** Thai display text, on the same calendar day in every browser and server time zone. */
export function formatScheduledDate(
    date: Date | string,
    options: Intl.DateTimeFormatOptions,
): string {
    return new Date(date).toLocaleDateString("th-TH", {
        ...options,
        timeZone: "Asia/Bangkok",
    });
}
