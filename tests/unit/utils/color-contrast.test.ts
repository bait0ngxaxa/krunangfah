import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import postcss from "postcss";
import { contrastRatio, relativeLuminance } from "@/lib/utils/color-contrast";

const readCss = (name: string): string => readFileSync(
    path.resolve(__dirname, "../../../app", name), "utf8",
);

const tokens = new Map<string, string>();
postcss.parse(readCss("design-tokens.css")).walkDecls(/^--/, (declaration) => {
    tokens.set(declaration.prop, declaration.value);
});

function cssToken(name: string, seen = new Set<string>()): string {
    if (seen.has(name)) throw new Error(`Circular color alias: ${name}`);
    const value = tokens.get(name);
    if (!value) throw new Error(`Missing color token: ${name}`);
    const alias = /^var\((--[\w-]+)\)$/.exec(value);
    if (!alias) return value;
    seen.add(name);
    return cssToken(alias[1], seen);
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

describe("design color tokens", () => {
    it("resolves every alias and references only defined variables", () => {
        function checkReferences(name: string, trail = new Set<string>()): void {
            const value = tokens.get(name);
            if (!value) throw new Error(`Missing color token: ${name}`);
            if (trail.has(name)) throw new Error(`Circular color alias: ${[...trail, name].join(" → ")}`);
            const next = new Set([...trail, name]);
            for (const [, reference] of value.matchAll(/var\((--[\w-]+)\)/g)) {
                checkReferences(reference, next);
            }
        }

        for (const name of tokens.keys()) checkReferences(name);
    });

    it.each([
        ["--ui-jade", "#00db87"],
        ["--ui-action", "#087b80"],
        ["--ui-action-hover", "#06686d"],
        ["--ui-action-active", "#05585c"],
        ["--ui-action-loading", "#08777b"],
        ["--ui-on-action", "#ffffff"],
        ["--ui-selection", "#e7f6f3"],
        ["--ui-accent", "#086d70"],
        ["--ui-control", "#458a84"],
        ["--ui-canvas", "#f1faf6"],
        ["--ui-surface", "#ffffff"],
        ["--ui-subtle", "#d6e7e2"],
        ["--ui-heading", "#1e293b"],
        ["--ui-body", "#4b5563"],
        ["--ui-muted", "#64748b"],
        ["--ui-disabled-surface", "#e5eceb"],
        ["--ui-disabled-text", "#52646a"],
        ["--ui-disabled-border", "#cfdad7"],
        ["--ui-danger", "#b42335"],
        ["--ui-danger-soft", "#fdecef"],
        ["--ui-focus", "#087b80"],
    ])("%s resolves to %s", (token, expected) => {
        expect(cssToken(token)).toBe(expected);
    });

    it.each([
        ["on-action", "action"],
        ["on-action", "action-hover"],
        ["on-action", "action-active"],
        ["on-action", "action-loading"],
        ["accent", "surface"],
        ["accent", "canvas"],
        ["accent", "selection"],
        ["accent", "selection-pressed"],
        ["disabled-text", "disabled-surface"],
        ["danger", "surface"],
        ["danger", "danger-soft"],
        ["danger", "danger-pressed"],
        ["heading", "surface"],
        ["body", "canvas"],
        ["muted", "surface"],
        ["muted-on-tint", "canvas"],
        ["muted-on-tint", "selection"],
        ["on-brand", "jade"],
    ])("%s text on %s reaches 4.5:1", (foreground, background) => {
        expect(contrastRatio(cssToken(`--ui-${foreground}`), cssToken(`--ui-${background}`))).toBeGreaterThanOrEqual(4.5);
    });

    it.each([
        ["focus", "surface"],
        ["focus", "canvas"],
        ["focus", "selection"],
        ["control", "surface"],
        ["control", "canvas"],
        ["control", "selection-pressed"],
        ["danger", "canvas"],
    ])("%s boundary against %s reaches 3:1", (foreground, background) => {
        expect(contrastRatio(cssToken(`--ui-${foreground}`), cssToken(`--ui-${background}`))).toBeGreaterThanOrEqual(3);
    });
});
