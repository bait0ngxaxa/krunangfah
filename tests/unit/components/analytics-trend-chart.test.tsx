// @vitest-environment jsdom

import { act, render as renderComponent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RiskLevelTrendChart } from "@/components/analytics/charts/RiskLevelTrendChart";
import { AnalyticsNavigationProvider, useAnalyticsNavigation } from "@/components/analytics/AnalyticsNavigationProvider";
import { TrendHistoryTooltip } from "@/components/analytics/charts/TrendHistoryChart";
import {
    buildFilterUrl,
    buildTrendModeUrl,
} from "@/components/analytics/filter-state";
import { transformTrendHistory } from "@/lib/actions/analytics/trend-history";
import type { TrendDataPoint, TrendHistory } from "@/lib/actions/analytics/types";

const nav = vi.hoisted(() => ({
    push: vi.fn(),
    search: "year=2569&semester=1&class=%E0%B8%A1.1%2F1",
}));

vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: nav.push }),
    usePathname: () => "/analytics",
    useSearchParams: () => new URLSearchParams(nav.search),
}));

const TREND: TrendDataPoint[] = [
    { period: "ต้นเทอม/1", academicYear: 2569, semester: 1, round: 1, blue: 3, green: 5, yellow: 2, orange: 1, red: 0 },
];

const TERMS = [
    { id: "t1", year: 2568, semester: 1 },
    { id: "t2", year: 2568, semester: 2 },
    { id: "t3", year: 2569, semester: 1 },
];

function history(rows: Array<[string, string, number]>, round: 1 | 2 = 1): TrendHistory {
    return {
        round,
        points: transformTrendHistory(
            rows.map(([termId, level, count]) => ({
                academic_year_id: termId,
                risk_level: level,
                count: BigInt(count),
            })),
            TERMS,
        ),
    };
}

function toggle(name: string): HTMLElement {
    const group = screen.getByRole("group", { name: "ช่วงเวลาของกราฟแนวโน้ม" });
    return within(group).getByRole("button", { name });
}

const DEFAULT_SEARCH = "year=2569&semester=1&class=%E0%B8%A1.1%2F1";

function render(element: ReactElement): ReturnType<typeof renderComponent> {
    return renderComponent(element, { wrapper: AnalyticsNavigationProvider });
}

class NoopResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}

beforeEach(() => {
    vi.clearAllMocks();
    nav.search = DEFAULT_SEARCH;
    vi.stubGlobal("ResizeObserver", NoopResizeObserver);
    window.matchMedia = vi.fn((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(() => false),
    }));
});

describe("RiskLevelTrendChart default view", () => {
    it("keeps today's chart with the selected-year option pressed", () => {
        render(<RiskLevelTrendChart trendData={TREND} />);

        expect(screen.getByRole("heading", { name: "กราฟแนวโน้มระดับความเสี่ยง" })).toBeTruthy();
        expect(screen.getByRole("img", { name: "กราฟแนวโน้มระดับความเสี่ยง" })).toBeTruthy();
        expect(toggle("ปีที่เลือก").getAttribute("aria-pressed")).toBe("true");
        expect(toggle("ย้อนหลัง 3 ปี").getAttribute("aria-pressed")).toBe("false");
        expect(screen.queryByText(/ผลคัดกรองครั้งที่/)).toBeNull();
        expect(screen.queryByText(/มีข้อมูลเพียง/)).toBeNull();
    });

    it("keeps the empty card, now with the toggle", () => {
        render(<RiskLevelTrendChart trendData={[]} />);

        expect(screen.getByText("ยังไม่มีข้อมูลการคัดกรอง")).toBeTruthy();
        expect(toggle("ย้อนหลัง 3 ปี")).toBeTruthy();
    });
});

describe("RiskLevelTrendChart toggle", () => {
    it("waits for a pending filter navigation before accepting a trend change", async () => {
        const user = userEvent.setup();
        const server = Promise.withResolvers<void>();
        function FilterNavigation(): ReactElement {
            const [, startTransition] = useAnalyticsNavigation();
            return <button onClick={() => startTransition(() => server.promise)}>เปลี่ยนตัวกรอง</button>;
        }

        render(<><FilterNavigation /><RiskLevelTrendChart trendData={TREND} /></>);
        await user.click(screen.getByRole("button", { name: "เปลี่ยนตัวกรอง" }));
        const historyButton = toggle("ย้อนหลัง 3 ปี");
        expect(historyButton).toHaveProperty("disabled", true);
        await user.click(historyButton);
        expect(nav.push).not.toHaveBeenCalled();

        await act(async () => { server.resolve(); });
        expect(historyButton).toHaveProperty("disabled", false);
        await user.click(historyButton);
        expect(nav.push).toHaveBeenCalledTimes(1);
    });

    it("adds trend=history and keeps every other param", async () => {
        render(<RiskLevelTrendChart trendData={TREND} />);

        await userEvent.setup().click(toggle("ย้อนหลัง 3 ปี"));

        expect(nav.push).toHaveBeenCalledTimes(1);
        const [url, options] = nav.push.mock.calls[0] as [string, { scroll: boolean }];
        const params = new URL(url, "http://localhost").searchParams;
        expect(params.get("trend")).toBe("history");
        expect(params.get("year")).toBe("2569");
        expect(params.get("semester")).toBe("1");
        expect(params.get("class")).toBe("ม.1/1");
        expect(options).toEqual({ scroll: false });
    });

    it("removes trend when switching back to the selected year", async () => {
        nav.search = "year=2569&trend=history";
        render(
            <RiskLevelTrendChart
                trendData={TREND}
                trendMode="history"
                trendHistory={history([["t1", "green", 2], ["t3", "red", 1]])}
            />,
        );

        await userEvent.setup().click(toggle("ปีที่เลือก"));

        expect(nav.push).toHaveBeenCalledWith("/analytics?year=2569", { scroll: false });
    });
});

describe("RiskLevelTrendChart history view", () => {
    it("shows the round caption and no short-data line with two terms of data", () => {
        render(
            <RiskLevelTrendChart
                trendData={[]}
                trendMode="history"
                trendHistory={history([["t1", "green", 2], ["t3", "red", 1]], 2)}
            />,
        );

        expect(screen.getByText("ผลคัดกรองครั้งที่ 2 ของแต่ละเทอม")).toBeTruthy();
        expect(screen.queryByText(/มีข้อมูลเพียง/)).toBeNull();
        expect(screen.getByRole("img", { name: "กราฟแนวโน้มระดับความเสี่ยงย้อนหลัง" })).toBeTruthy();
        expect(toggle("ย้อนหลัง 3 ปี").getAttribute("aria-pressed")).toBe("true");
    });

    it("says only one term has data", () => {
        render(
            <RiskLevelTrendChart
                trendData={TREND}
                trendMode="history"
                trendHistory={history([["t2", "yellow", 4]])}
            />,
        );

        expect(screen.getByText("มีข้อมูลเพียง 1 เทอม")).toBeTruthy();
        expect(screen.getByText("ผลคัดกรองครั้งที่ 1 ของแต่ละเทอม")).toBeTruthy();
    });

    it("falls back to the empty card when no term has data", () => {
        render(
            <RiskLevelTrendChart trendData={TREND} trendMode="history" trendHistory={history([])} />,
        );

        expect(screen.getByText("ยังไม่มีข้อมูลการคัดกรอง")).toBeTruthy();
        expect(screen.queryByRole("img")).toBeNull();
    });

    it("explains a point as share, count and total in the tooltip", () => {
        const { points } = history([["t3", "green", 2], ["t3", "red", 1]]);
        render(<TrendHistoryTooltip active payload={[{ payload: points[2] }]} />);

        expect(screen.getByText("เทอม: 1/2569")).toBeTruthy();
        expect(screen.getByText(/: 66\.7% \(2 คน\)$/)).toBeTruthy();
        expect(screen.getByText(/: 33\.3% \(1 คน\)$/)).toBeTruthy();
        expect(screen.getByText("คัดกรองทั้งหมด 3 คน")).toBeTruthy();
    });
});

describe("trend URL helpers", () => {
    const filters = { school: "all", class: "ม.1/1", year: "2569", semester: "all", round: "2" };

    it("keeps trend=history when another filter changes", () => {
        const url = buildFilterUrl("/analytics", filters, "history");

        expect(new URL(url, "http://localhost").searchParams.get("trend")).toBe("history");
        expect(buildFilterUrl("/analytics", filters)).not.toContain("trend=");
    });

    it("sets and removes only the trend param", () => {
        expect(buildTrendModeUrl("/analytics", "round=2", "history")).toBe("/analytics?round=2&trend=history");
        expect(buildTrendModeUrl("/analytics", "trend=history", "selected-year")).toBe("/analytics");
    });
});
