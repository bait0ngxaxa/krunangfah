// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import postcss from "postcss";
import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button, ButtonSpinner, buttonVariants } from "@/components/ui/Button";

describe("Button", () => {
    it.each(["primary", "secondary", "ghost", "danger"] as const)(
        "renders the %s variant through the native button API",
        (variant) => {
            const ref = createRef<HTMLButtonElement>();
            render(
                <Button ref={ref} variant={variant} name="intent" value="save" type="submit" form="student-form">
                    บันทึก
                </Button>,
            );
            const button = screen.getByRole<HTMLButtonElement>("button", { name: "บันทึก" });
            expect(ref.current).toBe(button);
            expect(button.type).toBe("submit");
            expect(button.name).toBe("intent");
            expect(button.value).toBe("save");
            expect(button.getAttribute("form")).toBe("student-form");
            expect(button.classList.contains(`ui-button--${variant}`)).toBe(true);
        },
    );

    it("keeps an accessible pending name and blocks repeated native activation", async () => {
        const user = userEvent.setup();
        const onClick = vi.fn();
        const { rerender } = render(<Button onClick={onClick}>บันทึก</Button>);
        const idle = screen.getByRole<HTMLButtonElement>("button", { name: "บันทึก" });
        await user.click(idle);
        idle.blur();

        rerender(
            <Button variant="primary" aria-busy={true} onClick={onClick}>
                <ButtonSpinner /> กำลังบันทึก…
            </Button>,
        );
        const pending = screen.getByRole<HTMLButtonElement>("button", { name: "กำลังบันทึก…" });
        expect(pending.disabled).toBe(true);
        expect(pending.getAttribute("aria-busy")).toBe("true");
        expect(pending.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
        await user.click(pending);
        await user.tab();
        expect(document.activeElement).not.toBe(pending);
        expect(onClick).toHaveBeenCalledTimes(1);

        rerender(<Button aria-busy="false" onClick={onClick}>บันทึก</Button>);
        await user.click(screen.getByRole("button", { name: "บันทึก" }));
        expect(onClick).toHaveBeenCalledTimes(2);
    });

    it("applies distinct fill rules to disabled and pending buttons", () => {
        const css = readFileSync(path.resolve(__dirname, "../../../app/buttons.css"), "utf8");
        const unavailableRules: string[] = [];
        const pendingRules: string[] = [];
        postcss.parse(css).walkRules((rule) => {
            rule.walkDecls("background-color", (declaration) => {
                if (declaration.value === "var(--ui-disabled-surface)") unavailableRules.push(rule.selector);
                if (declaration.value === "var(--btn-loading)") pendingRules.push(rule.selector);
            });
        });
        render(
            <>
                <Button variant="primary" disabled>บันทึก</Button>
                <Button variant="primary" disabled aria-busy={true}>กำลังบันทึก…</Button>
            </>,
        );
        const unavailable = screen.getByRole("button", { name: "บันทึก" });
        const pending = screen.getByRole("button", { name: "กำลังบันทึก…" });
        expect(unavailableRules.some((selector) => unavailable.matches(selector))).toBe(true);
        expect(unavailableRules.some((selector) => pending.matches(selector))).toBe(false);
        expect(pendingRules.some((selector) => pending.matches(selector))).toBe(true);
        expect(pendingRules.some((selector) => unavailable.matches(selector))).toBe(false);
    });

    it("preserves an unavailable button and the native disabled attribute", async () => {
        const onClick = vi.fn();
        render(<Button disabled onClick={onClick}>บันทึก</Button>);
        const button = screen.getByRole<HTMLButtonElement>("button", { name: "บันทึก" });
        expect(button.disabled).toBe(true);
        expect(button.hasAttribute("aria-busy")).toBe(false);
        await userEvent.click(button);
        expect(onClick).not.toHaveBeenCalled();
    });

    it("applies variant and sizing utilities to a regular action link", () => {
        render(
            <a href="/students" className={buttonVariants({ variant: "primary", size: "lg", fullWidth: true, className: "min-h-11" })}>
                จัดการนักเรียน
            </a>,
        );
        const link = screen.getByRole("link", { name: "จัดการนักเรียน" });
        expect(link.getAttribute("href")).toBe("/students");
        expect([...link.classList]).toEqual(expect.arrayContaining(["ui-button", "ui-button--primary", "w-full", "min-h-11", "px-6"]));
    });
});
