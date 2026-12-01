import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSafeCallbackUrl } from "@/components/auth/SignInForm";

describe("getSafeCallbackUrl", () => {
    const origin = "https://app.example.invalid";

    beforeEach(() => {
        vi.stubGlobal("window", { location: { origin } });
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it.each([
        ["/", "/"],
        ["/settings", "/settings"],
        ["/students/1?tab=profile#top", "/students/1?tab=profile#top"],
        ["/school/../settings?tab=account#security", "/settings?tab=account#security"],
        ["/school/%2e%2e/settings", "/settings"],
        ["/labels/a%2Fb?filter=a%5Cb#section%202", "/labels/a%2Fb?filter=a%5Cb#section%202"],
    ])("preserves the internal destination for %s", (input, expected) => {
        const destination = getSafeCallbackUrl(input);
        expect(destination).toBe(expected);
        expect(destination.startsWith("/")).toBe(true);
        expect(destination.startsWith("//")).toBe(false);
        expect(new URL(destination, origin).origin).toBe(origin);
    });

    it.each([
        undefined,
        "",
        "https://outside.example.invalid/login",
        "//outside.example.invalid/login",
        "https://app.example.invalid/settings",
        "https://[",
        "settings",
        "/settings/%",
        "/settings/%2",
        "/settings\\account",
        "/settings\t/account",
    ])("uses the same-origin fallback for invalid input %j", (input) => {
        const destination = getSafeCallbackUrl(input);
        expect(destination).toBe("/dashboard");
        expect(new URL(destination, origin).origin).toBe(origin);
    });

    it("rejects a different origin reported when parsing the final navigation reference", () => {
        const originGetter = vi.spyOn(URL.prototype, "origin", "get")
            .mockReturnValueOnce(origin)
            .mockReturnValueOnce("https://outside.example.invalid");

        const destination = getSafeCallbackUrl("/school/../settings?tab=account#security");
        originGetter.mockRestore();

        expect(destination).toBe("/dashboard");
        expect(new URL(destination, origin).origin).toBe(origin);
    });

    it.each(["..", "%2e%2e"])("rejects a network-path reference created by normalizing %s", (segment) => {
        const input = `/school/${segment}//app.example.invalid/settings?tab=account#security`;
        const parsed = new URL(input, origin);
        const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;

        // The original single-parse policy accepted the input and returned this reference.
        expect(parsed.origin).toBe(origin);
        expect(normalized).toBe("//app.example.invalid/settings?tab=account#security");
        // As in App Router navigation, a new URL interprets the serialization as a reference.
        expect(new URL(normalized, `${origin}/signin`).href).toBe(`${origin}/settings?tab=account#security`);
        expect(new URL(normalized, `${origin}/signin`).pathname).not.toBe(parsed.pathname);
        expect(getSafeCallbackUrl(input)).toBe("/dashboard");
    });
});
