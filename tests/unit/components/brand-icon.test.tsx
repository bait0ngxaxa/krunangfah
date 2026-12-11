// @vitest-environment jsdom

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { ComponentProps } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, expectTypeOf, it } from "vitest";
import { BrandIcon } from "@/components/ui/BrandIcon";
import { HelpPageHeader } from "@/components/student/help/HelpPageHeader";
import { getColorConfig } from "@/lib/config/help-page-config";
import { brandIcons } from "@/lib/constants/brand-icons";

afterEach(cleanup);

const approvedFamilies = [
    ["brand", "0 0 128 128", [
        "admin", "analytics", "assessment", "audit", "care", "classroom", "conversation",
        "data-management", "encouragement", "guidelines", "home", "home-visit", "import", "invite",
        "referral", "role", "school", "security", "settings", "skill", "students", "worksheet",
    ]],
    ["compact", "0 0 32 32", ["analytics", "conversation", "home", "home-visit", "screening", "settings", "students", "worksheet"]],
] as const;

const permittedElements = ["svg", "defs", "linearGradient", "stop", "path", "rect", "circle"];

it.each(approvedFamilies)("serves the approved %s family as local SVGs", (family, viewBox, names) => {
    const folder = join(process.cwd(), "public", "assets", "icons", family);
    expect(Object.keys(brandIcons[family]).sort()).toEqual(names);
    expect(readdirSync(folder).sort()).toEqual(names.map((name) => name + ".svg").sort());

    for (const [name, src] of Object.entries(brandIcons[family])) {
        expect(src).toBe("/assets/icons/" + family + "/" + name + ".svg");
        const xml = readFileSync(join(folder, name + ".svg"), "utf8");
        const svg = new DOMParser().parseFromString(xml, "image/svg+xml").documentElement;
        expect(svg.namespaceURI).toBe("http://www.w3.org/2000/svg");
        expect(svg.getAttribute("viewBox")).toBe(viewBox);
        expect(xml).not.toMatch(/<!|<\?/u);

        for (const element of [svg, ...svg.querySelectorAll("*")]) {
            expect(permittedElements).toContain(element.localName);
            for (const attribute of element.attributes) {
                expect(attribute.localName).not.toMatch(/^(on|href$|style$)/iu);
                if (attribute.value.includes("url(")) {
                    expect(attribute.value).toMatch(/^url\(#[a-z]+\)$/u);
                    expect(svg.querySelector("#" + attribute.value.slice(5, -1))).not.toBeNull();
                }
            }
        }
    }
});

it("accepts only approved compact identifiers", () => {
    type CompactProps = Extract<ComponentProps<typeof BrandIcon>, { variant: "compact" }>;
    expectTypeOf<CompactProps["name"]>().toEqualTypeOf<"analytics" | "conversation" | "home" | "home-visit" | "screening" | "settings" | "students" | "worksheet">();
});

it("renders a decorative static image with explicit dimensions", () => {
    const { container } = render(<BrandIcon name="care" variant="brand" size={40} />);
    const image = container.querySelector("img");
    expect(image?.getAttribute("src")).toBe(brandIcons.brand.care);
    expect(image?.getAttribute("width")).toBe("40");
    expect(image?.getAttribute("height")).toBe("40");
    expect(image?.getAttribute("alt")).toBe("");
    expect(image?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByRole("img")).toBeNull();
});

it.each(["screening", "worksheet", "conversation", "home-visit"] as const)(
    "renders %s as a decorative, sized mask inside a named tab",
    (name) => {
        render(
            <button type="button" role="tab">
                <BrandIcon name={name} variant="compact" size={18} />
                ดูประวัติ
            </button>,
        );

        const tab = screen.getByRole("tab", { name: "ดูประวัติ" });
        const icon = tab.querySelector<HTMLElement>('span[aria-hidden="true"]');
        expect(icon?.style.maskImage).toContain(brandIcons.compact[name]);
        expect(icon?.style.width).toBe("18px");
        expect(icon?.style.height).toBe("18px");
        expect(screen.queryByRole("img")).toBeNull();
    },
);

it("uses a single workflow mark in the care header and preserves the visible context", () => {
    const config = getColorConfig("blue");
    const props = { studentName: "นักเรียนสมมติ", config };
    const { container, rerender } = render(<HelpPageHeader {...props} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(brandIcons.brand.care);

    rerender(<HelpPageHeader {...props} icon="conversation" title="ขั้นตอนการช่วยเหลือนักเรียน" />);
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(brandIcons.brand.conversation);
    expect(screen.getByRole("heading", { name: "ขั้นตอนการช่วยเหลือนักเรียน" })).toBeTruthy();
    expect(screen.getByText(props.studentName)).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
});
