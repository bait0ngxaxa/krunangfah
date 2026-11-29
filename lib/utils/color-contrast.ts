/**
 * WCAG 2.x contrast for #rrggbb colours. Used to keep design tokens honest
 * (AA normal text needs 4.5:1); no runtime caller needs it.
 */

const HEX_COLOR = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

function linearChannel(value: number): number {
    const channel = value / 255;
    return channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
    const match = HEX_COLOR.exec(hex.trim());
    if (!match) throw new Error(`Expected a #rrggbb colour, got "${hex}"`);
    const [red, green, blue] = match
        .slice(1)
        .map((part) => linearChannel(Number.parseInt(part, 16)));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(foreground: string, background: string): number {
    const [lighter, darker] = [
        relativeLuminance(foreground),
        relativeLuminance(background),
    ].sort((left, right) => right - left);
    return (lighter + 0.05) / (darker + 0.05);
}
