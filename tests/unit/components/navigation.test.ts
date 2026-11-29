import { describe, expect, it } from "vitest";
import { getShellRoute, matchesPath } from "@/components/layout/navigation";

describe("protected shell routes", () => {
    it.each([
        ["/dashboard", "root"],
        ["/students", "root"],
        ["/analytics", "root"],
        ["/settings", "root"],
        ["/students/student-1", "detail"],
        ["/students/import", "focused"],
        ["/students/student-1/help", "focused"],
        ["/students/student-1/help/conversation", "focused"],
        ["/students/student-1/help/guidelines", "focused"],
        ["/students/student-1/help/start", "focused"],
        ["/students/student-1/help/start/assessment", "focused"],
        ["/students/student-1/help/start/encouragement", "focused"],
        ["/teachers/add", "detail"],
        ["/teachers/skill", "detail"],
        ["/school/classes", "detail"],
        ["/admin/system", "detail"],
        ["/admin/invites", "detail"],
        ["/admin/users", "redirect"],
        ["/admin/data-management", "redirect"],
        ["/students-old", "unknown"],
        ["/settings-old", "unknown"],
        ["/students/import/help", "unknown"],
        ["/students/student-1/helpful", "unknown"],
        ["/students/student-1/constructor", "unknown"],
        ["/students/student-1/help/start/other", "unknown"],
        ["/admin/users/other", "unknown"],
        ["/admin/systemic", "unknown"],
        ["/invite/synthetic", "unknown"],
        [null, "unknown"],
    ])("uses %s as %s", (pathname, mode) => {
        expect(getShellRoute(pathname).mode).toBe(mode);
    });

    it("matches navigation destinations at a segment boundary", () => {
        expect(matchesPath("/students/student-1/help", "/students")).toBe(true);
        expect(matchesPath("/students-old/student-1", "/students")).toBe(false);
    });
});
