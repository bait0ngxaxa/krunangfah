import type { ReactElement } from "react";
import type { Session } from "next-auth";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import DashboardPage from "@/app/(protected)/dashboard/page";
import Loading from "@/app/(protected)/dashboard/loading";
import { QueryErrorState } from "@/components/ui/QueryErrorState";

const mocks = vi.hoisted(() => ({
    dashboard: vi.fn(),
    academicYear: vi.fn(),
    requireAuth: vi.fn(),
}));
vi.mock("@/components/dashboard/DashboardActionList", () => ({ DashboardActionList: () => null }));
vi.mock("@/lib/auth/session", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/lib/actions/dashboard.actions", () => ({ getDashboardData: mocks.dashboard }));
vi.mock("@/lib/actions/academic-year.actions", () => ({ getCurrentAcademicYearRecord: mocks.academicYear }));

beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireAuth.mockResolvedValue({ user: { role: "class_teacher" } });
    mocks.dashboard.mockResolvedValue({
        status: "success",
        data: {
            studentCount: 123456789,
            teacher: {
                firstName: "กาญจนาภรณ์พิชญานันท์",
                lastName: "จิรเมธากุลวัฒนศิริ",
                advisoryClass: "ห้องเรียนโครงการวิทยาศาสตร์และเทคโนโลยี",
                projectRole: "coordinate",
                user: { school: { name: "โรงเรียนทดสอบ" } },
            },
        },
    });
    mocks.academicYear.mockResolvedValue({ status: "success", data: { year: 2569, semester: 2 } });
});

type DashboardContentProps = { session: Session };
type DashboardBoundary = ReactElement<{
    children: ReactElement<DashboardContentProps, (props: DashboardContentProps) => Promise<ReactElement>>;
    fallback: ReactElement;
}>;

async function getDashboardBoundary(): Promise<DashboardBoundary> {
    const page = await DashboardPage() as ReactElement<{ children: DashboardBoundary }>;
    return page.props.children;
}

async function resolveContent(): Promise<ReactElement> {
    const { children } = (await getDashboardBoundary()).props;
    return children.type(children.props);
}

it("uses the same accessible, non-interactive loading state for route loading and Suspense", async () => {
    const boundary = await getDashboardBoundary();
    const fallback = renderToStaticMarkup(boundary.props.fallback);
    expect(fallback).toBe(renderToStaticMarkup(<Loading />));
    expect(fallback).toContain('role="status" aria-label="กำลังโหลดแดชบอร์ด"');
    expect(fallback).not.toMatch(/<(a|button)\b/);
    expect(mocks.dashboard).not.toHaveBeenCalled();
});

it.each(["dashboard", "academicYear"] as const)("surfaces a %s query failure for retry", async (query) => {
    mocks[query].mockResolvedValue({ status: "transient_error", requestId: "synthetic-error" });
    const content = await resolveContent();
    expect(content.type).toBe(QueryErrorState);
    expect(content.props).toMatchObject({ requestId: "synthetic-error" });
    if (query === "dashboard") expect(mocks.academicYear).not.toHaveBeenCalled();
});

it.each(["forbidden", "not_found"] as const)("keeps %s distinct from an empty Dashboard", async (status) => {
    mocks.dashboard.mockResolvedValue({ status });
    const html = renderToStaticMarkup(await resolveContent());
    expect(html).toContain('role="alert"');
    expect(html).toContain("ไม่มีสิทธิ์เข้าถึงข้อมูลหน้าหลัก");
    expect(mocks.academicYear).not.toHaveBeenCalled();
});

it("preserves the profile action when the teacher record is missing", async () => {
    mocks.dashboard.mockResolvedValue({ status: "empty", data: { teacher: null, studentCount: 0 } });
    expect(renderToStaticMarkup(await resolveContent())).toContain('href="/teacher-profile"');
    expect(mocks.academicYear).not.toHaveBeenCalled();
});

it("retains the actual academic year, advisory class and formatted count", async () => {
    const html = renderToStaticMarkup(await resolveContent());
    expect(html).toContain("2569 เทอม 2");
    expect(html).toContain("123,456,789");
    expect(html).toContain("ห้องเรียนโครงการวิทยาศาสตร์และเทคโนโลยี");
    expect(html).toContain("ทีมประสานงาน (Coordinate)");
});
