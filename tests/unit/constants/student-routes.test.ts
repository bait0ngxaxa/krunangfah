import { describe, expect, it } from "vitest";
import {
    readCareReturnContext,
    studentHelpAssessmentRoute,
    studentHelpConversationRoute,
    studentHelpEncouragementRoute,
    studentHelpGuidelinesRoute,
    studentHelpRoute,
    studentHelpStartRoute,
    studentRoute,
} from "@/lib/constants/student-routes";

describe("student-routes", () => {
    const studentId = "std_123";

    it("should build base student routes", () => {
        expect(studentRoute(studentId)).toBe("/students/std_123");
        expect(studentHelpRoute(studentId)).toBe("/students/std_123/help");
        expect(studentHelpConversationRoute(studentId)).toBe(
            "/students/std_123/help/conversation",
        );
    });

    it("should build optional query routes only when values exist", () => {
        expect(studentHelpGuidelinesRoute(studentId)).toBe(
            "/students/std_123/help/guidelines",
        );
        expect(studentHelpGuidelinesRoute(studentId, "phq_1")).toBe(
            "/students/std_123/help/guidelines?phqResultId=phq_1",
        );
        expect(studentHelpStartRoute(studentId)).toBe(
            "/students/std_123/help/start",
        );
        expect(studentHelpStartRoute(studentId, "phq_2")).toBe(
            "/students/std_123/help/start?phqResultId=phq_2",
        );
    });

    it("should build assessment and encouragement routes with ordered query", () => {
        expect(studentHelpAssessmentRoute(studentId, 3)).toBe(
            "/students/std_123/help/start/assessment?activity=3",
        );
        expect(studentHelpAssessmentRoute(studentId, 3, "phq_3")).toBe(
            "/students/std_123/help/start/assessment?activity=3&phqResultId=phq_3",
        );

        expect(studentHelpEncouragementRoute(studentId, 2)).toBe(
            "/students/std_123/help/start/encouragement?activity=2",
        );
        expect(
            studentHelpEncouragementRoute(studentId, 2, {
                type: "external",
                phqResultId: "phq_4",
            }),
        ).toBe(
            "/students/std_123/help/start/encouragement?activity=2&phqResultId=phq_4&type=external",
        );
    });
});


describe("care return context", () => {
    it("keeps list state independent from detail state and care selection", () => {
        const context = readCareReturnContext({
            list: "year=clp0000000000000000000001&round=1&page=3",
            year: "clp0000000000000000000002",
            round: "2",
            tab: "activities",
            counselingPage: "2",
            phqResultId: "unrelated",
        });
        const contextWithSelection = {
            ...context,
            activity: "5",
            phqResultId: "unrelated",
        };
        const href = studentHelpAssessmentRoute("student", 1, "selected", contextWithSelection);
        const params = new URL(href, "https://example.test").searchParams;
        expect(Object.fromEntries(params)).toEqual({
            list: "year=clp0000000000000000000001&round=1&page=3",
            year: "clp0000000000000000000002",
            round: "2",
            tab: "activities",
            counselingPage: "2",
            activity: "1",
            phqResultId: "selected",
        });
        expect(studentRoute("student", context)).not.toContain("phqResultId");
    });

    it("discards ambiguous snapshots and unsafe detail fields", () => {
        const context = readCareReturnContext({
            list: ["page=2", "page=3"],
            tab: "javascript:alert(1)",
            year: ["x", "y"],
            homeVisitPage: "2e3",
            phqPage: "2",
            redirect: "//external.test",
        });
        expect(studentRoute("student", context)).toBe("/students/student?list=&phqPage=2");
    });
});
