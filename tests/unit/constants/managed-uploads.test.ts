import { describe, expect, it } from "vitest";
import { parseManagedUploadUrl } from "@/lib/constants/uploads";
import {
    describeEntry, describeUrl, parseAuditTarget, toManagedUrl,
} from "@/lib/services/storage-audit/targets";

const UUID_NAME = "0b8f7c52-7a2f-4c55-9d2f-0f6d2c1f9a11.png";

describe("managed upload URLs", () => {
    it.each([
        [`/api/uploads/worksheets/${UUID_NAME}`, "worksheets"],
        [`/api/uploads/home-visits/${UUID_NAME}`, "home-visits"],
    ])("accepts %s", (url, category) => {
        expect(parseManagedUploadUrl(url)).toEqual({ category, fileName: UUID_NAME });
        expect(parseAuditTarget(url)).toEqual({ category, fileName: UUID_NAME });
    });

    it.each([
        "", "/api/uploads/worksheets/", "/api/uploads/avatars/a.png", "/uploads/worksheets/a.png",
        "/api/uploads/worksheets/nested/a.png", "/api/uploads/worksheets/.", "/api/uploads/worksheets/..",
        "/api/uploads/worksheets/../home-visits/a.png", "/api/uploads/worksheets/..\\a.png",
        "/api/uploads/worksheets/a\0.png", "/api/uploads/worksheets//etc/passwd", "/etc/passwd",
        "C:\\Windows\\win.ini", "https://example.test/api/uploads/worksheets/a.png",
    ])("refuses %j for the worker and the audit", (url) => {
        expect(parseManagedUploadUrl(url)).toBeNull();
        expect(parseAuditTarget(url)).toBeNull();
    });

    it.each([
        "a.png?download=1", "a.png#top", "%2e%2e%2fa.png", "a%00.png", "a b.png", "รูป.png", ".hidden",
        "a:b.png", `${"a".repeat(256)}.png`,
    ])("refuses the non-canonical name %j in the audit only", (name) => {
        expect(parseManagedUploadUrl(`/api/uploads/worksheets/${name}`)).not.toBeNull();
        expect(parseAuditTarget(`/api/uploads/worksheets/${name}`)).toBeNull();
        expect(toManagedUrl("worksheets", name)).toBeNull();
    });
});

describe("report identifiers", () => {
    it.each([
        UUID_NAME,
        "cmy2oai7o0000vqtcfep3n9ci_activity1_1775600000000.jpg",
        "cmy2oai7o0000vqtcfep3n9ci_visit_1775600000000.jpeg",
    ])("shows the generated name %s", (name) => {
        expect(describeEntry("worksheets", name)).toBe(`worksheets/${name}`);
    });

    it.each(["somchai_jaidee.png", "สมชาย.png"])("hides the name %s, which could identify a person", (name) => {
        const shown = describeEntry("home-visits", name);
        expect(shown).toMatch(/^home-visits\/\[unrecognized:[0-9a-f]{12}\]$/);
        expect(describeEntry("home-visits", name)).toBe(shown);
    });

    it("never repeats an unsupported URL", () => {
        expect(describeUrl("/srv/private/somchai.png")).toMatch(/^\[unsupported:[0-9a-f]{12}\]$/);
    });
});
