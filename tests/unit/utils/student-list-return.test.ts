import { describe, expect, it } from "vitest";
import { buildStudentListReturnHref } from "@/lib/utils/student-list-return";

describe("student list return URL", () => {
    it.each([
        "https://outside.invalid",
        "//outside.invalid/students",
        "javascript:alert(1)",
        "list=page%3D2",
        "class=%E0",
        "class=invalid%2",
        "school=%00",
        "page=2&page=3",
    ])("falls back for invalid snapshots (%s)", (list) => {
        expect(buildStudentListReturnHref({ list, year: "legacy-term" })).toBe("/students");
    });

    it("rejects a duplicated snapshot and accepts an intentionally empty snapshot", () => {
        expect(buildStudentListReturnHref({ list: ["page=2", "page=3"] })).toBe("/students");
        expect(buildStudentListReturnHref({ list: "", round: "2" })).toBe("/students");
    });

    it("uses list normalization for typed values and dependencies", () => {
        expect(buildStudentListReturnHref({
            list: "risk=invalid&page=-2&referred=false&year=invalid&round=2&unscreened=year",
        })).toBe("/students?unscreened=year");
        expect(buildStudentListReturnHref({
            list: "page=02&risk=blue&year=cmaaaaa000000000000000001&unscreened=year",
        })).toBe("/students?risk=blue&year=cmaaaaa000000000000000001&page=2");
        expect(buildStudentListReturnHref({
            list: "round=2&page=3",
        })).toBe("/students");
    });
});
