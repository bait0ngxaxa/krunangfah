const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

// Reuse the approved CDP harness without changing its source or baseline guard.
const candidate = process.env.MOBILE_SHELL_CANDIDATE_SHA;
const baseline = "03a95971e324ff3aeb055b210647141ec054a9bb";
assert.match(candidate ?? "", /^[a-f0-9]{40}$/);
assert.notEqual(candidate, baseline);
assert.equal(execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(), candidate);
// Next dev can generate guidance in the isolated checkout while it serves the app.
execFileSync("git", ["diff", "--exit-code", candidate, "--", ".", ":(exclude)AGENTS.md"]);

const run = mkdtempSync(path.join(tmpdir(), "krunangfah-shell-capture-"));
const output = path.join(run, "evidence");
mkdirSync(output);
if (process.env.MOBILE_SHELL_FIXTURES) {
    copyFileSync(
        path.join(process.env.MOBILE_SHELL_FIXTURES, "synthetic-import.xlsx"),
        path.join(output, "synthetic-import.xlsx"),
    );
}
const original = path.join(__dirname, "..", "mobile-baseline-03a9597", "capture.cjs");
let source = readFileSync(original, "utf8").replaceAll("\r\n", "\n");
function adapt(before, after) {
    assert.equal(source.split(before).length, 2, "Expected one capture adapter anchor");
    source = source.replace(before, after);
}

adapt(
    'const { appOrigin: origin, baseline, baselineOutput, cdpOrigin } = require("./config.cjs");\nconst output = baselineOutput();',
    `const origin = "http://127.0.0.1:48317";
const cdpOrigin = "http://127.0.0.1:48318";
const candidate = ${JSON.stringify(candidate)};
const output = ${JSON.stringify(output)};`,
);
adapt('JSON.stringify({ baseline,', 'JSON.stringify({ candidate,');
adapt('async()=>press("button","เปิดเมนูหลัก")', 'async()=>press("button","เปิดเมนูบัญชี")');
adapt('                await press("button","เปิดเมนูหลัก");\n', '');
adapt('mobileNav:rect(button("เมนูหลัก")), desktopNav:rect(button("เมนูบัญชี"))',
    `bottomNav:rect(bottomNav), account:rect(button("เมนูบัญชี")),
                    desktopNavVisible: visible(nav?.querySelector("a[href='/students']")),
                    bottomNavVisible: visible(bottomNav),
                    bottomLinks: [...(bottomNav?.querySelectorAll("a") ?? [])].map((link) => {
                        const range = document.createRange();
                        range.selectNodeContents(link.lastElementChild);
                        const text = range.getBoundingClientRect();
                        const box = link.getBoundingClientRect();
                        return { label: link.textContent, current: link.getAttribute("aria-current"),
                            target: rect(link), labelFits: text.left >= box.left && text.right <= box.right &&
                                text.top >= box.top && text.bottom <= box.bottom };
                    }),
                    topInset: getComputedStyle(document.querySelector(".protected-shell")).paddingTop,
                    bottomInset: getComputedStyle(document.querySelector(".protected-shell")).paddingBottom,
                    navbarLoading: !!document.querySelector('[role=status][aria-label="กำลังโหลดแถบนำทาง"]'),
                    routeLoading: !!document.querySelector('[role=status][aria-label="กำลังโหลดหน้านักเรียน"]'),`);
adapt('                const modal = document.querySelector("[aria-modal=true]");',
    `                const modal = document.querySelector("[aria-modal=true]");
                const bottomNav = document.querySelector(".mobile-bottom-nav");
                const visible = (el) => !!(el?.getClientRects().length && getComputedStyle(el).visibility === "visible");`);
adapt('const role="class_teacher";', `const role="class_teacher";
            await capture("dashboard-landscape",role,"/dashboard",key("main","ครูตัวอย่าง"),[[568,320]]);
            await capture("import",role,"/students/import",key("h1","นำเข้าข้อมูลนักเรียน"),[[390,844]]);
            await capture("analytics-sticky",role,"/analytics",async()=>{
                await expectText("main","สรุป");
                await evaluate(()=>window.scrollTo(0,500));
            },[[1440,900]]);`);
adapt('["dashboard","navbar-open","student-list"', '["dashboard-landscape","import","analytics-sticky","dashboard","navbar-open","student-list"');
adapt('["system-center","system-invites","system-legacy-users","system-legacy-data"]',
    '["query-error","system-center","system-invites","system-legacy-users","system-legacy-data"]');
adapt('["empty-students","school-management"', '["query-error","empty-students","school-management"');
adapt('            await capture("system-center"', `            if (only.has("query-error")) {
                await capture("query-error","system_admin","/settings",key("[role=status]","โหลดสถานะข้อมูลไม่สำเร็จ"),[[390,844]]);
            }
            await capture("system-center"`);

const script = path.join(run, "capture.cjs");
writeFileSync(script, source, "utf8");
console.log(output);
const cases = process.argv.length > 2 ? process.argv.slice(2) : [
    "dashboard", "dashboard-landscape", "student-list", "analytics", "analytics-sticky",
    "settings", "student-profile", "help", "activity", "import", "import-error",
    "school-management", "teacher-management", "system-center", "system-invites",
    "system-legacy-users", "system-legacy-data", "navbar-open", "empty-students",
    "students-loading", "counseling",
];
const result = spawnSync(process.execPath, [script, ...cases], { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
