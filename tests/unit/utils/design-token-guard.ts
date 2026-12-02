
import ts from "typescript";

const palette = String.raw`(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[1-9]\d{1,2}|white|black)`;
const colorUtility = new RegExp(String.raw`(?:^|:)(?:-)?(?:bg|text|border(?:-[trblesxy])?|divide(?:-[xy])?|ring(?:-offset)?|outline|from|via|to|shadow|inset-shadow|drop-shadow|fill|stroke|accent|caret|decoration)-(?:${palette})(?:/[\w.\[\]%]+)?!?$`);
const stateOpacity = /(?:^|:)(?:disabled|aria-busy|aria-disabled|aria-\[(?:busy|disabled)=true\]):.*(?:^|:)opacity-\d+!?$|(?:^|:)(?:disabled|aria-busy|aria-disabled|aria-\[(?:busy|disabled)=true\]):opacity-(?:\d+|\[[^\]]+\])!?$/;
const arbitraryColor = /(?:^|:)(?:bg|text|border(?:-[trblesxy])?|ring(?:-offset)?|outline|from|via|to|shadow|drop-shadow|fill|stroke|accent|caret|divide)-\[(?:color:|--|var\(--|#[a-f\d]|(?:rgba?|hsla?|oklch|oklab|lab|lch|color|color-mix)\(|(?:white|black|gray|grey|red|blue|green|rebeccapurple)(?:\]|_))/i;
const literalColor = /(?:^|[\s:'"\x60(,\[])#(?:[a-f\d]{8}|[a-f\d]{6}|[a-f\d]{3,4})(?![a-f\d\w-])|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\([^)]*\)/gi;
const legacyToken = /--brand-(?:on-primary|primary(?:-hover|-soft)?)\b|--btn-primary-(?:from|to)\b/g;
const token = /[^\s"'{}\x60,;]+/g;
const sharedOverride = /(?:^|:)(?:bg-(?!none$)|border-(?!(?:0|2|4|8|solid|dashed|dotted|double|hidden|none)$)|text-(?!xs$|sm$|base$|lg$|xl$|\d+xl$|left$|right$|center$|start$|end$|justify$|wrap$|nowrap$|balance$|pretty$|ellipsis$|clip$|\[\d)|(?:from|via|to|opacity|cursor)-)/;

export interface StyleOccurrence {
    key: string;
    line: number;
}

export function scanStyles(file: string, source: string): StyleOccurrence[] {
    const css = file.endsWith(".css");
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const matches: StyleOccurrence[] = [];

    function add(key: string, index: number): void {
        matches.push({ key, line: ast.getLineAndCharacterOfPosition(index).line + 1 });
    }

    function scanValue(value: string, start: number): void {
        for (const match of value.matchAll(literalColor)) add("literal " + match[0].trimStart(), start + (match.index ?? 0));
        for (const match of value.matchAll(legacyToken)) add("legacy " + match[0], start + (match.index ?? 0));
        if (css) return;
        for (const match of value.matchAll(token)) {
            const word = match[0];
            if (colorUtility.test(word) || arbitraryColor.test(word) || stateOpacity.test(word)) {
                add("utility " + word, start + (match.index ?? 0));
            }
        }
    }

    function visit(node: ts.Node): void {
        if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
            scanValue(node.text, node.getStart(ast) + 1);
        }

        if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
            const name = node.tagName.getText(ast);
            const attr = node.attributes.properties.find((prop): prop is ts.JsxAttribute =>
                ts.isJsxAttribute(prop) && prop.name.getText(ast) === "className");
            const classes = attr?.initializer?.getText(ast) ?? "";
            if (name === "Button" || /\bui-button\b|buttonVariants\(/.test(classes)) {
                for (const match of classes.matchAll(token)) {
                    const word = match[0];
                    if (sharedOverride.test(word) && !colorUtility.test(word) && !arbitraryColor.test(word) && !stateOpacity.test(word)) {
                        add("shared-button override " + word, (attr?.getStart(ast) ?? node.getStart(ast)) + (match.index ?? 0));
                    }
                }
            }
        }
        ts.forEachChild(node, visit);
    }

    if (css) scanValue(source, 0);
    else visit(ast);
    return matches;
}

export type ExceptionBudget = Record<string, Record<string, number>>;

export function newOccurrences(file: string, occurrences: StyleOccurrence[], budget: ExceptionBudget): string[] {
    const used = new Map<string, number>();
    return occurrences.flatMap(({ key, line }) => {
        const count = (used.get(key) ?? 0) + 1;
        used.set(key, count);
        return count > (budget[file]?.[key] ?? 0) ? [file + ":" + line + " " + key] : [];
    });
}
