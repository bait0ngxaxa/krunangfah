
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { newOccurrences, scanStyles, type ExceptionBudget } from "./design-token-guard";

const root = path.resolve(__dirname, "../../..");

function sourceFiles(directory: string): string[] {
    return readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
        const name = directory + "/" + entry.name;
        if (entry.isDirectory()) return sourceFiles(name);
        return /\.(css|[cm]?[jt]sx?)$/.test(entry.name) ? [name] : [];
    });
}

const fixture = "components/Example.tsx";
const exceptionKinds = new Set(["chart", "risk", "curriculum", "mask", "email", "existing"]);

function keys(code: string): string[] {
    return scanStyles(fixture, code).map((item) => item.key);
}

describe("design token guard", () => {
    it("recognizes composed, conditional, and multiline utilities and legacy pending opacity", () => {
        const code = [
            'const base = "bg-cyan-500 text-white";',
            'const styles = cn(base, active ? "bg-blue-600" : "bg-gray-100 hover:bg-gray-200");',
            'const view = <Button className={\x60ui-button',
            '    focus:ring-emerald-400',
            '    disabled:opacity-50',
            '    aria-busy:hover:opacity-40',
            '    bg-action border-control',
            '\x60} />;',
        ].join("\n");
        expect(keys(code)).toEqual(expect.arrayContaining([
            "utility bg-cyan-500", "utility text-white", "utility bg-blue-600",
            "utility bg-gray-100", "utility hover:bg-gray-200", "utility focus:ring-emerald-400",
            "utility disabled:opacity-50", "utility aria-busy:hover:opacity-40",
            "shared-button override bg-action", "shared-button override border-control",
        ]));
    });

    it("recognizes raw colors and arbitrary CSS color values", () => {
        expect(keys('const x = <div className="bg-[#abc] text-[color:var(--x)]" style={{ color: "rgb(1 2 3)" }} />;'))
            .toEqual(expect.arrayContaining(["literal [#abc", "literal rgb(1 2 3)", "utility bg-[#abc]", "utility text-[color:var(--x)]"]));
    });

    it("accepts semantic colors, transparent, currentColor, sizing, and other unrelated utilities", () => {
        expect(keys('const x = <><div className="bg-canvas text-heading border-subtle focus:ring-focus shadow-summary/80 bg-transparent text-current w-[12px] text-[11px] border-2 stroke-2 opacity-60" /><Button className="w-full rounded-lg text-xs px-2 border-2" /><svg fill="currentColor" /></>;'))
            .toEqual([]);
    });

    it("accepts documented clinical and artwork occurrences with exact counts and locations", () => {
        const budget = {
            "lib/risk.ts": { "utility bg-amber-400": 1 },
            "components/Artwork.tsx": { "literal #aabbcc": 1 },
            "components/Vendor.tsx": { "literal #123456": 1 },
        };
        const clinical = scanStyles("lib/risk.ts", 'const cls = "bg-amber-400";');
        const artwork = scanStyles("components/Artwork.tsx", 'const fill = "#aabbcc";');
        const vendor = scanStyles("components/Vendor.tsx", 'const logoInk = "#123456";');
        expect(newOccurrences("lib/risk.ts", clinical, budget)).toEqual([]);
        expect(newOccurrences("components/Artwork.tsx", artwork, budget)).toEqual([]);
        expect(newOccurrences("components/Vendor.tsx", vendor, budget)).toEqual([]);
        expect(newOccurrences("lib/risk.ts", [...clinical, ...clinical], budget)).toHaveLength(1);
        expect(newOccurrences("lib/other.ts", clinical, budget)).toHaveLength(1);
        expect(newOccurrences("components/Artwork.tsx", [...artwork, ...vendor], budget)).toHaveLength(1);
    });
});

it("rejects new unmanaged styling and stale exception counts in first-party code", () => {
    const inventory = readFileSync(path.join(__dirname, "design-token-exceptions.tsv"), "utf8");
    const files = ["app", "components", "hooks", "lib"].flatMap(sourceFiles);
    const exceptions: ExceptionBudget = {};
    for (const line of inventory.trimEnd().split(/\r?\n/)) {
        if (line.startsWith("#")) continue;
        const [file, kind, count, key] = line.split("\t");
        expect(exceptionKinds.has(kind), line).toBe(true);
        expect(Number.isSafeInteger(Number(count)) && Number(count) > 0, line).toBe(true);
        const entries = exceptions[file] ??= {};
        expect(entries[key], file + " " + key).toBeUndefined();
        entries[key] = Number(count);
    }
    const violations = files.flatMap((file) => {
        const source = readFileSync(path.join(root, file), "utf8");
        const occurrences = scanStyles(file, source).filter(({ key }) =>
            file !== "app/design-tokens.css" || !key.startsWith("literal "));
        const known = exceptions[file] ?? {};
        const seen = new Map<string, number>();
        for (const { key } of occurrences) seen.set(key, (seen.get(key) ?? 0) + 1);
        const stale = Object.entries(known).flatMap(([key, count]) =>
            (seen.get(key) ?? 0) < count ? [file + " reduce exception count for " + key] : [],
        );
        delete exceptions[file];
        return [...newOccurrences(file, occurrences, { [file]: known }), ...stale];
    });

    expect(Object.keys(exceptions), "exceptions for missing source files").toEqual([]);
    expect(violations).toEqual([]);
});
