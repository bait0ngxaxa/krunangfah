// @vitest-environment jsdom

import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Users } from "lucide-react";
import { SWRConfig } from "swr";
import { afterEach, expect, it, vi } from "vitest";
import { DashboardActionList } from "@/components/dashboard/DashboardActionList";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { StudentResultItem } from "@/components/dashboard/student-search/StudentResultItem";
import { StudentSearch } from "@/components/dashboard/student-search/StudentSearch";
import { PageBanner } from "@/components/ui/PageBanner";

const { push, search } = vi.hoisted(() => ({ push: vi.fn(), search: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/actions/student/main", () => ({ searchStudents: search }));

afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

it.each([
    {
        userRole: "class_teacher",
        studentCount: 42,
        isPrimary: false,
        actions: [
            ["/students/import", "นำเข้าข้อมูลนักเรียน", "brand/import"],
            ["/teachers/skill", "อัพสกิลคุณครู", "brand/skill"],
            ["/students", "ดูนักเรียนทั้งหมด", "compact/students"],
            ["/analytics", "ดูสรุปผลคัดกรอง", "brand/analytics"],
        ],
    },
    {
        userRole: "school_admin",
        studentCount: 42,
        isPrimary: true,
        actions: [
            ["/teachers/add", "จัดการข้อมูลครู", "brand/role"],
            ["/school/classes", "จัดการครูในระบบ", "brand/role"],
            ["/students/import", "นำเข้าข้อมูลนักเรียน", "brand/import"],
            ["/teachers/skill", "อัพสกิลคุณครู", "brand/skill"],
            ["/students", "ดูนักเรียนทั้งหมด", "compact/students"],
            ["/analytics", "ดูสรุปผลคัดกรอง", "brand/analytics"],
        ],
    },
    {
        userRole: "school_admin",
        studentCount: 0,
        isPrimary: false,
        actions: [
            ["/teachers/add", "เชิญครูเข้าระบบ", "brand/invite"],
            ["/students/import", "นำเข้าข้อมูลนักเรียน", "brand/import"],
            ["/teachers/skill", "อัพสกิลคุณครู", "brand/skill"],
            ["/analytics", "ดูสรุปผลคัดกรอง", "brand/analytics"],
        ],
    },
    {
        userRole: "system_admin",
        studentCount: 0,
        isPrimary: false,
        actions: [
            ["/admin/system", "ศูนย์ดูแลระบบ", "brand/admin"],
            ["/admin/invites", "จัดการลิงก์คำเชิญ", "brand/invite"],
            ["/students", "ดูนักเรียนทั้งหมด", null],
            ["/analytics", "ดูสรุปผลคัดกรอง", "brand/analytics"],
        ],
    },
] as const)("preserves card names and destinations in order for $userRole ($isPrimary)", async ({
    userRole, studentCount, isPrimary, actions,
}) => {
    render(<DashboardActionList {...{ userRole, studentCount, isPrimary }} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(actions.length);
    actions.forEach(([href, title, asset], index) => {
        const link = links[index];
        expect(link.getAttribute("href")).toBe(href);
        expect(within(link).getByRole("heading", { name: title })).toBeTruthy();
        const mark = link.querySelector<HTMLElement>('[src^="/assets/icons/"], [style*="/assets/icons/"]');
        expect(mark?.getAttribute("aria-hidden") ?? null).toBe(asset ? "true" : null);
        if (asset) {
            expect(mark?.getAttribute("src") ?? mark?.style.maskImage).toContain("/assets/icons/" + asset + ".svg");
        }
        expect(within(link).queryByRole("img")).toBeNull();
    });
    expect(Boolean(screen.queryByText("ยังไม่มีข้อมูลนักเรียน"))).toBe(
        !studentCount && userRole !== "system_admin",
    );
    const input = await screen.findByRole("textbox", {
        name: userRole === "system_admin" ? /เลขบัตรประชาชน/ : "พิมพ์ชื่อ, นามสกุล หรือรหัสนักเรียน...",
    });
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getByText(userRole === "system_admin"
        ? "พิมพ์ชื่อ, นามสกุล, รหัสนักเรียน หรือเลขบัตรประชาชน..."
        : "พิมพ์ชื่อ, นามสกุล หรือรหัสนักเรียน...").tagName).toBe("LABEL");
    const lastLink = links[links.length - 1];
    expect(lastLink.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it.each([
    ["teacher", "สวัสดีชั้นเป็นครูนางฟ้า", "ครู"],
    ["system_admin", "สวัสดีผู้ดูแลระบบครูนางฟ้า", ""],
] as const)("keeps identity and stats in the %s header", (variant, greeting, prefix) => {
    const teacherName = "กาญจนาภรณ์ ศรีสวัสดิ์อนันตคุณ";
    const schoolName = "โรงเรียนสาธิตเพื่อการเรียนรู้และการพัฒนาชุมชน";
    const subtitle = "ผู้ประสานงานโครงการดูแลช่วยเหลือนักเรียนประจำโรงเรียน";
    render(<DashboardHeader {...{ variant, teacherName, schoolName, subtitle }}
        stats={[{ icon: <Users className="size-3.5 shrink-0 text-heading stroke-[2.5]" aria-hidden="true" />, label: "จำนวนนักเรียนคัดกรอง", value: "123,456,789", unit: "คน" }]}
    />);

    expect(screen.getByRole("heading", { name: greeting })).toBeTruthy();
    expect(screen.getByRole("heading", { name: prefix + teacherName })).toBeTruthy();
    expect(screen.getByText(schoolName)).toBeTruthy();
    expect(screen.getByText(subtitle)).toBeTruthy();
    expect(screen.getByText("จำนวนนักเรียนคัดกรอง")).toBeTruthy();
    expect(screen.getByText("123,456,789 คน")).toBeTruthy();
    expect(screen.getByRole("img", { name: "รูปโปรไฟล์ครู" })).toBeTruthy();
});

it("keeps the shared banner's default back link and allows an opt-in dashboard illustration", () => {
    const { rerender } = render(<PageBanner title="หน้าตัวอย่าง" />);
    expect(screen.getByRole("link", { name: "กลับหน้าหลัก" }).getAttribute("href")).toBe("/dashboard");

    rerender(<PageBanner title="ระบบดูแลช่วยเหลือนักเรียน" compactMobile
        imageSizes="208px" imageSrc="/image/dashboard/main.webp" showBackButton={false}
        actionNode={<span>ปี 2569 เทอม 2</span>}
    />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("heading", { name: "ระบบดูแลช่วยเหลือนักเรียน" })).toBeTruthy();
    expect(screen.getByText("ปี 2569 เทอม 2")).toBeTruthy();
    const illustration = screen.getByRole("img", { name: "Banner Illustration" });
    expect(illustration.getAttribute("src")).toContain("dashboard%2Fmain.webp");
    expect(illustration.getAttribute("sizes")).toBe("208px");
});

it.each([
    ["red", "เสี่ยงสูงมาก", "🔴"],
    ["orange", "เสี่ยงสูง", "🟠"],
    ["yellow", "เสี่ยงปานกลาง", "🟡"],
    ["green", "เสี่ยงต่ำ", "🟢"],
    ["blue", "ปกติ", "🔵"],
    [null, null, null],
] as const)("preserves the public result row for %s", async (level, label, emoji) => {
    const onClick = vi.fn();
    const student = {
        id: "synthetic-student",
        firstName: "นักเรียนสังเคราะห์ชื่อยาวสำหรับทดสอบ",
        lastName: "นามสกุลตัวอย่าง",
        class: "ม.1/1",
        studentId: "MOB-01",
        nationalId: "XXXXXXXXXX123",
        school: { name: "โรงเรียนตัวอย่างเพื่อทดสอบการตัดบรรทัดภาษาไทย" },
        phqResults: level ? [{ riskLevel: level, totalScore: 0 }] : [],
    };
    render(<StudentResultItem student={student} onClick={onClick} canViewNationalId />);
    const row = screen.getByRole("button", { name: /นักเรียนสังเคราะห์ชื่อยาวสำหรับทดสอบ/ });
    expect(within(row).getByText(student.school.name)).toBeTruthy();
    expect(within(row).getByText("เลขบัตร XXXXXXXXXX123")).toBeTruthy();
    expect(within(row).getByText("#MOB-01")).toBeTruthy();
    if (label && emoji) {
        expect(within(row).getByText(label)).toBeTruthy();
        expect(within(row).getByText(emoji)).toBeTruthy();
    } else {
        expect(within(row).queryByText(/^(เสี่ยงสูงมาก|เสี่ยงสูง|เสี่ยงปานกลาง|เสี่ยงต่ำ|ปกติ)$/)).toBeNull();
    }
    await userEvent.setup().click(row);
    expect(onClick).toHaveBeenCalledExactlyOnceWith(student.id);
});

it("keeps one live search through loading, results, navigation, and clearing", async () => {
    const student = {
        id: "synthetic-id", firstName: "นักเรียนสังเคราะห์", lastName: "เพื่อทดสอบ",
        class: "ม.1/1", studentId: "MOB-01", nationalId: "0000000000000", phqResults: [],
    };
    let resolveSearch: (value: { status: "success"; data: typeof student[] }) => void = () => {};
    search.mockReturnValue(new Promise((resolve) => { resolveSearch = resolve; }));
    const user = userEvent.setup();
    render(<SWRConfig value={{ provider: () => new Map() }}><StudentSearch /></SWRConfig>);
    expect(screen.getByText("พิมพ์เพื่อค้นหานักเรียน")).toBeTruthy();
    const input = screen.getByRole("textbox", { name: "พิมพ์ชื่อ, นามสกุล หรือรหัสนักเรียน..." });

    await user.click(input);
    await user.paste("สังเคราะห์");
    expect(await screen.findByRole("status", { name: "กำลังค้นหา" })).toBeTruthy();
    await act(async () => { window.dispatchEvent(new Event("resize")); });
    expect((input as HTMLInputElement).value).toBe("สังเคราะห์");
    expect(search).toHaveBeenCalledExactlyOnceWith("สังเคราะห์");

    await act(async () => { resolveSearch({ status: "success", data: [student] }); });
    await user.click(await screen.findByRole("button", { name: /นักเรียนสังเคราะห์ เพื่อทดสอบ/ }));
    expect(push).toHaveBeenCalledWith("/students/synthetic-id");
    expect(screen.queryByText(/0000000000000/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "ล้างคำค้นหา" }));
    expect((input as HTMLInputElement).value).toBe("");
    expect(document.activeElement).toBe(input);
    expect(screen.queryByRole("list")).toBeNull();
});

it.each([
    [{ status: "empty", data: [] }, "ไม่พบนักเรียน"],
    [{ status: "forbidden" }, "ไม่มีสิทธิ์ค้นหาข้อมูลนักเรียน"],
    [{ status: "transient_error", requestId: "fixture-error" }, "โหลดข้อมูลไม่สำเร็จ"],
] as const)("distinguishes search outcome $status", async (result, message) => {
    search.mockResolvedValue(result);
    const user = userEvent.setup();
    render(<SWRConfig value={{ provider: () => new Map() }}><StudentSearch canSearchNationalId /></SWRConfig>);
    await user.click(screen.getByRole("textbox", { name: /เลขบัตรประชาชน/ }));
    await user.paste("0000000000000");
    expect(await screen.findByText(message)).toBeTruthy();
    if (result.status === "transient_error") {
        search.mockResolvedValue({ status: "empty", data: [] });
        await user.click(screen.getByRole("button", { name: "โหลดข้อมูลอีกครั้ง" }));
        expect(await screen.findByText("ไม่พบนักเรียน")).toBeTruthy();
        expect(search).toHaveBeenCalledTimes(2);
    }
});
