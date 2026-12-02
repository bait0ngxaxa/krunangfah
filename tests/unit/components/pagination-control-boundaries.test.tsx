// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PaginationControls } from "@/components/ui/PaginationControls";
import { ListSearchField } from "@/components/ui/ListSearchField";

it.each([1, 2, 3])("preserves available directions on page %i", (page) => {
    const previous = vi.fn();
    const next = vi.fn();
    render(<PaginationControls currentPage={page} totalPages={3} onPrevious={previous} onNext={next} />);
    const left = screen.getByRole<HTMLButtonElement>("button", { name: "ก่อนหน้า" });
    const right = screen.getByRole<HTMLButtonElement>("button", { name: "ถัดไป" });
    expect(left.disabled).toBe(page === 1);
    expect(right.disabled).toBe(page === 3);
    expect(left.classList.contains("ui-button--secondary")).toBe(true);
    expect(right.classList.contains("ui-button--secondary")).toBe(true);
    fireEvent.click(left);
    fireEvent.click(right);
    expect(previous).toHaveBeenCalledTimes(page === 1 ? 0 : 1);
    expect(next).toHaveBeenCalledTimes(page === 3 ? 0 : 1);
});

it("labels the search field and applies the interactive boundary without affecting changes", () => {
    const change = vi.fn();
    render(<ListSearchField label="ค้นหา" placeholder="ชื่อ" resultSummary="" value="" onChange={change} />);
    const field = screen.getByRole("searchbox", { name: "ค้นหา" });
    expect(field.classList.contains("border-control")).toBe(true);
    fireEvent.change(field, { target: { value: "ตัวอย่าง" } });
    expect(change).toHaveBeenCalledWith("ตัวอย่าง");
});
