import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buttonVariants } from "@/components/ui/Button";
import { contrastRatio, relativeLuminance } from "@/lib/utils/color-contrast";

const WCAG_AA_NORMAL_TEXT = 4.5;
const globalsCss = readFileSync(path.resolve(__dirname, "../../../app/globals.css"), "utf8");

function cssToken(name: string): string {
    const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(globalsCss);
    if (!match) throw new Error(`--${name} is not a #rrggbb token in globals.css`);
    return match[1];
}

describe("contrastRatio", () => {
    it("matches the WCAG reference values", () => {
        expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
        expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
        expect(relativeLuminance("#ffffff")).toBeCloseTo(1, 5);
        expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
    });

    it("is symmetric and rejects non-hex input", () => {
        expect(contrastRatio("#0f172a", "#0bd0d9")).toBe(contrastRatio("#0bd0d9", "#0f172a"));
        expect(() => relativeLuminance("cyan")).toThrow();
    });
});

describe("--brand-on-primary", () => {
    const onPrimary = cssToken("brand-on-primary");

    it.each(["brand-primary", "brand-primary-hover"])(
        "reaches WCAG AA on --%s",
        (token) => {
            expect(contrastRatio(onPrimary, cssToken(token))).toBeGreaterThanOrEqual(
                WCAG_AA_NORMAL_TEXT,
            );
        },
    );

    // Tailwind v4 oklch cyan-500 / cyan-600 (hover) converted to sRGB.
    it.each([
        ["cyan-500", "#00b8db"],
        ["cyan-600", "#0092b8"],
    ])("reaches WCAG AA on %s", (_name, background) => {
        expect(contrastRatio(onPrimary, background)).toBeGreaterThanOrEqual(WCAG_AA_NORMAL_TEXT);
    });

    it("replaces white, which failed on the cyan fill", () => {
        expect(contrastRatio("#ffffff", cssToken("brand-primary"))).toBeLessThan(WCAG_AA_NORMAL_TEXT);
    });

    it("is the primary button's text colour", () => {
        const classes = buttonVariants({ variant: "primary" });

        expect(classes).toContain("text-[var(--brand-on-primary)]");
        expect(classes).not.toMatch(/(^|\s)text-white(\s|$)/);
    });
});
