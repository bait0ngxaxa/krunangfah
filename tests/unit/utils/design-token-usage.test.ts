import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const root = path.resolve(__dirname, "../../..");
const colorSources = new Set([
    "app/design-tokens.css",
    "app/glow-blobs.css", // Alpha-mask samples for the existing blur shapes.
    "components/analytics/charts/RiskLevelByGradeChart.tsx",
    "components/analytics/charts/RiskLevelTrendChart.tsx",
    "components/analytics/charts/TrendHistoryChart.tsx",
    "components/student/phq/PHQTrendChart.tsx",
    "components/ui/RiskPieChart.tsx",
    "lib/constants/risk-levels.ts",
    "lib/notifications/email.ts", // Email clients use a separate inline stylesheet.
]);

function sourceFiles(directory: string): string[] {
    return readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
        const name = directory + "/" + entry.name;
        if (entry.isDirectory()) return sourceFiles(name);
        return /\.(css|[cm]?[jt]sx?)$/.test(entry.name) ? [name] : [];
    });
}

it("keeps first-party styling colors in the token source or an explicit exception", () => {
    const files = ["app", "components", "hooks", "lib"].flatMap(sourceFiles);
    const violations: string[] = [];

    for (const file of files) {
        const lines = readFileSync(path.join(root, file), "utf8").split(/\r?\n/);
        for (const [index, line] of lines.entries()) {
            const legacy = /--brand-(on-primary|primary(?:-hover|-soft)?)\b|--btn-primary-(?:from|to)\b/.test(line);
            const literal = /(?:["'\x60\[\s:(,])#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgba?|hsla?|oklch|oklab)\(/i.test(line);
            const oldButton = /\bui-button(?:--[\w-]+)?\b/.test(line) &&
                /\bdisabled:opacity-|\bbg-(?:cyan|emerald)-[4-7]00\b/.test(line);
            if (legacy || oldButton || (literal && !colorSources.has(file))) {
                violations.push(`${file}:${index + 1}`);
            }
        }
    }

    expect(violations).toEqual([]);
});
