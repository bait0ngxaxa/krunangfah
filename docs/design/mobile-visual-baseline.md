# ภาพอ้างอิงและวิธีตรวจประสบการณ์มือถือ

เอกสารนี้ใช้กับ [สัญญาการออกแบบ](mobile-experience.md) และ [รายการเส้นทาง](mobile-inventory.md) ภาพอ้างอิงจากแอป local ของ baseline `03a95971e324ff3aeb055b210647141ec054a9bb` สร้างจากข้อมูลสังเคราะห์ทั้งหมด ใช้ตรวจองค์ประกอบของ UI ปัจจุบันในสภาวะที่ระบุ และเป็นฐานเทียบภาพสำหรับ PR ที่เริ่มปรับการแสดงผล

## สภาพแวดล้อม

- Chrome `158.0.8127.38` แบบ headless บน Windows ผ่าน Chrome DevTools Protocol, DPR 1, browser locale/UA ปกติ ใช้ mobile layout และ touch emulation ที่ 320–768px ใช้ desktop metrics ที่ 1023px ขึ้นไป ไม่มี device preset
- แอปรัน `npm run dev` ของ Next.js 16.4.5 บน loopback เมื่อถ่ายภาพซ่อนเฉพาะ dev toolbar ของ Next.js ผ่าน DevTools แอปใช้ asset และโค้ด UI จาก baseline
- PostgreSQL 16 และ Redis 7 ชั่วคราวบน loopback, ใช้ migrations เดิมและ `prisma/seed.ts` สำหรับปี/เทอมปัจจุบัน (2/2569) กับผู้ดูแลระบบ เพิ่ม school/class/user/student/PHQ-A แบบสังเคราะห์ในฐานชั่วคราวเดียวกัน รหัสบัตรประชาชนทุกแถวว่าง ไม่มีไฟล์หรือ session จาก production
- [Manifest ต้นฉบับ](mobile-baseline-03a9597/manifest.json) บันทึก 113 ภาพพร้อม SHA-256, viewport, บทบาท, เส้นทางแบบตัด ID และผลการวัด โดยตัดข้อความจาก DOM ออก [ภาพ sign-in ที่ 390px](mobile-baseline-03a9597/sign-in-390x844.png) และ [ภาพ counseling ที่ 320px](mobile-baseline-03a9597/counseling-320x568.png) เป็น PNG ต้นฉบับใน Git ผู้รีวิวตรวจ hash ได้โดยตรง ภาพต้นฉบับอีก 111 ภาพอยู่ในชุด local ของรอบแรกและไม่มีที่เก็บ artifact ร่วมสำหรับชุดเต็ม จึงยังตรวจพิกเซลของภาพต้นฉบับเหล่านั้นจากเครื่องอื่นไม่ได้ Manifest และขั้นตอนด้านล่างใช้สร้างชุดตรวจซ้ำได้

## Viewport matrix

| CSS viewport | จุดตรวจ |
| --- | --- |
| 320×568 | compact mobile และจอสั้น |
| 375×667, 390×844 | standard mobile |
| 430×932 | large mobile |
| 768×1024 | tablet portrait และขอบ `md` |
| 1023×768, 1024×768, 1025×768 | ขอบ `lg` ก่อน ที่ และหลัง breakpoint |
| 1440×900 | desktop |

## วิธีสร้างภาพซ้ำ

ใช้ [seed.cjs](../../scripts/mobile-baseline-03a9597/seed.cjs), [capture.cjs](../../scripts/mobile-baseline-03a9597/capture.cjs) และ [config.cjs](../../scripts/mobile-baseline-03a9597/config.cjs) จาก PR โดยไม่เพิ่ม dependencies

ใช้ PowerShell 7 จาก checkout ของ PR ที่มีสคริปต์ด้านล่าง ต้องมี Node.js 24.22.1, Docker และ Chrome/Chromium ที่รองรับ headless CDP ใช้ PostgreSQL กับ Redis ที่สร้างใหม่สำหรับรอบนี้ คำสั่งสร้าง path เองจากตำแหน่ง checkout และ temporary directory ของเครื่อง

```powershell
$tools = (Resolve-Path 'scripts/mobile-baseline-03a9597').Path
$run = Join-Path ([System.IO.Path]::GetTempPath()) ("mobile-baseline-" + [guid]::NewGuid().ToString('N'))
$baseline = Join-Path $run 'baseline'
$env:MOBILE_BASELINE_OUTPUT = Join-Path $run 'evidence'
New-Item -ItemType Directory -Path $run | Out-Null
git worktree add --detach $baseline 03a95971e324ff3aeb055b210647141ec054a9bb

$env:POSTGRES_PASSWORD = [guid]::NewGuid().ToString('N')
$pg = docker run -d --rm --tmpfs /var/lib/postgresql/data -e POSTGRES_USER=mobile_baseline -e POSTGRES_PASSWORD -e POSTGRES_DB=krunangfah_mobile_baseline -p 127.0.0.1:56571:5432 postgres:16-alpine
$redis = docker run -d --rm -p 127.0.0.1:56572:6379 redis:7-alpine redis-server --save '' --appendonly no
docker exec $pg pg_isready -U mobile_baseline -d krunangfah_mobile_baseline
docker exec $redis redis-cli ping
```

หลังจาก PostgreSQL ตอบ accepting connections และ Redis ตอบ PONG ให้รันต่อใน shell เดิม หยุดขั้นตอนเมื่อคำสั่งใดล้มเหลว ใช้ worktree ใหม่ที่ไม่มีไฟล์ .env จากระบบจริง หากมี port ที่ระบุถูกใช้อยู่ ให้ใช้เครื่องหรือสภาพแวดล้อมทดสอบที่เปิด port สำหรับรอบนี้ได้

```powershell
$env:DATABASE_URL = "postgresql://mobile_baseline:${env:POSTGRES_PASSWORD}@127.0.0.1:56571/krunangfah_mobile_baseline"
$env:DIRECT_URL = $env:DATABASE_URL
$env:REDIS_URL = 'redis://127.0.0.1:56572'
$env:RATE_LIMIT_DRIVER = 'redis'
$env:NEXTAUTH_URL = 'http://127.0.0.1:48317'
$env:NEXT_PUBLIC_APP_URL = $env:NEXTAUTH_URL
$env:TZ = 'Asia/Bangkok'
$env:MOBILE_BASELINE_PASSWORD = 'Aa1!' + [guid]::NewGuid().ToString('N')
$env:ADMIN_EMAIL = 'system@example.invalid'
$env:ADMIN_PASSWORD = $env:MOBILE_BASELINE_PASSWORD
Remove-Item Env:RESEND_API_KEY -ErrorAction SilentlyContinue

Set-Location $baseline
npm ci
npm run prisma:generate
npm exec -- prisma migrate deploy --schema prisma/schema.prisma
npm exec -- tsx prisma/seed.ts
node (Join-Path $tools 'seed.cjs')
$app = Start-Job -ArgumentList $baseline -ScriptBlock {
    param($source)
    Set-Location $source
    npm run dev -- --hostname 127.0.0.1 --port 48317
}
```

เมื่อ `Receive-Job $app -Keep` แสดงว่า Next.js พร้อม ให้กำหนด `$chrome` เป็น executable ของ Chrome/Chromium ที่ติดตั้งบนเครื่อง แล้วเปิดโปรไฟล์ใหม่แยกจากการใช้งานปกติที่ port 48318

```powershell
$profile = Join-Path $run 'chrome-profile'
$browser = Start-Process -FilePath $chrome -ArgumentList @(
    '--headless=new',
    '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=48318',
    ('--user-data-dir="' + $profile + '"'),
    '--no-first-run',
    'about:blank'
) -PassThru
Invoke-RestMethod 'http://127.0.0.1:48318/json/version' | Select-Object Browser
node (Join-Path $tools 'capture.cjs')
```

ผลอยู่ที่ `$env:MOBILE_BASELINE_OUTPUT` พร้อม manifest และ SHA-256 ของภาพ ภาพ rerun อาจต่างจากต้นฉบับตาม browser, OS, แถบ scrollbar, วัน/เทอมที่ seed และการโหลด ใช้คำสั่ง capture เดิมต่อท้ายด้วยชื่อเคส เช่น `sign-in counseling` เพื่อจับซ้ำเฉพาะเคส หาก route loading จับไม่ได้ ให้ตรวจรายการ failures ใน manifest และรันซ้ำด้วยชื่อ `students-loading` สคริปต์เปิด dialog และ import preview โดยใช้ข้อมูลสังเคราะห์และหยุดก่อนยืนยัน ส่วนการเข้าหน้าเริ่มกิจกรรมใช้ฐานชั่วคราวตาม behavior เดิม

เมื่อเสร็จ ให้หยุด `$browser` และ `$app` ที่สร้างข้างต้น และรัน `docker stop $pg $redis` เก็บหลักฐานที่ตรวจแล้วเท่านั้น และนำ worktree ชั่วคราวออกเมื่อใช้งานเสร็จ

## การเปรียบเทียบใน PR ที่ปรับ UI

ใช้ baseline และ candidate บน browser, viewport, role, สถานะ, ตำแหน่ง scroll และ fixture เดียวกัน จัดลำดับตรวจดังนี้

1. เปรียบเทียบภาพปกติที่ viewport ตัวแทนและ desktop ตรวจกรณี 1023/1024/1025px เมื่อแก้ shell หรือ sticky layout และเพิ่ม 767/768/769px เมื่อแก้ประวัติ PHQ-A สังเกตภาพ ฟอนต์ สี เงา ขอบ สัดส่วน พื้นที่กด และข้อความไทย ตรวจ document width และองค์ประกอบที่ตัดเนื้อหาโดยไม่ตั้งใจควบคู่กับการเลื่อนจริง
2. ตรวจ loading, empty, error, filtered results, direct URL, Back/Forward, focus order, pending และชื่อ accessible name เมื่อสัมพันธ์กับงาน ทดสอบ screen reader อย่างน้อย VoiceOver บน iOS หรือ TalkBack บน Android สำหรับ flow ที่เปลี่ยน รวมตรวจ keyboard-only บน desktop
3. บนอุปกรณ์จริง ทดสอบ Safari/iOS และ Chrome/Android ใน portrait/landscape พร้อม keyboard ภาษาไทยและ browser chrome ตรวจ safe area, ปุ่ม submit และ focus ที่ท้ายฟอร์ม, modal dismiss และการคืนตำแหน่งเลื่อน ทดสอบ reduced motion และการขยายข้อความ ตรวจ tap และ scroll จริงแยกจากภาพ emulation
4. ใช้เทสต์ใน [source inventory](mobile-inventory.md) และ [CI](../engineering/GITHUB_ACTIONS_INTEGRATION_CI.md) ยืนยัน behavior/roles และบันทึกผล visual review แยกจาก CI กรณีที่ไม่มีภาพหรือมีเพียงซอร์สให้ระบุสิ่งที่ยังต้องตรวจใน PR ที่จะเปลี่ยนหน้าดังกล่าว

## ผล baseline

ชุด baseline มี 113 PNG ชื่อในคอลัมน์หลักฐานคือ prefix ของไฟล์ในชุดภาพเต็ม และรายละเอียด viewport/role อยู่ใน manifest

| หน้าหรือสถานะ | บทบาท / เส้นทาง | หลักฐาน |
| --- | --- | --- |
| Landing และ sign-in | บุคคลทั่วไป `/`, `/signin` | `landing-*`, `sign-in-*` ครบเก้าขนาด |
| Forgot/reset, คำเชิญและ 404 | บุคคลทั่วไป `/forgot-password`, `/reset-password` ไม่มี token, `/invite/[token]`, `/invite/admin/[token]` ลิงก์ใช้ไม่ได้ และ URL ที่ไม่มีหน้า | `forgot-password-*`, `reset-missing-*`, `invite-invalid-*`, `admin-invite-invalid-*`, `not-found-390x844.png` |
| Dashboard และเมนูมือถือ | CT `/dashboard` | `dashboard-*` ครบเก้าขนาด, `navbar-open-*` ที่หกขนาดต่ำกว่า 1024px |
| รายการนักเรียน | CT `/students` ห้องที่มีข้อมูล, ห้องว่าง และระหว่างโหลดจากลิงก์ navbar | `student-list-*`, `empty-students-390x844.png`, `students-loading-390x844.png` |
| Profile และประวัติการคัดกรอง | CT `/students/[id]` | `student-profile-*`, `assessment-history-*` เลื่อนถึงหัวข้อประวัติ ในแต่ละชุดมี 320, 390, 768, 1440px |
| การช่วยเหลือและใบงาน | CT `/students/[id]/help`, `/students/[id]/help/start` | `help-*`, `activity-*` |
| บันทึกการดูแลและส่งต่อ | CT `/students/[id]` เปิดจากปุ่มในหน้า ตัวอย่างสีเหลืองสำหรับ counseling, home visit และส่งต่อให้ครู ตัวอย่างสีแดงสำหรับส่งต่อโรงพยาบาล | `counseling-*`, `home-visit-*`, `teacher-referral-*`, `hospital-referral-*` ที่ 320, 390, 1440px |
| Analytics | CT `/analytics` | `analytics-*` ที่ 320, 390, 768, 1440px |
| Import | CT `/students/import` workbook สังเคราะห์และไฟล์นามสกุลที่ไม่รองรับ | `import-preview-*`, `import-error-*` ก่อนยืนยันนำเข้า |
| จัดการโรงเรียนและครู | SA หลัก `/school/classes`, `/teachers/add` และ SA รอง `/school/classes` | `school-management-*`, `teacher-management-*`, `secondary-school-390x844.png` |
| ศูนย์ดูแลระบบและคำเชิญ | SYS `/admin/system`, `/admin/invites` และปลายทางของ `/admin/users`, `/admin/data-management` | `system-center-*`, `system-invites-*`, `system-legacy-users-390x844.png`, `system-legacy-data-390x844.png` |
| ทักษะครู บัญชี และเริ่ม onboarding | CT `/teachers/skill`, `/settings` และ CT ที่ยังไม่มีโปรไฟล์ `/teacher-profile` | `teacher-skill-390x844.png`, `settings-*`, `onboarding-profile-390x844.png` |

### สิ่งที่พบจากภาพและการวัด

- Dashboard ใช้ปุ่ม hamburger ถึง 1023px แล้วเปลี่ยนเป็นลิงก์เดสก์ท็อปและเมนูบัญชีที่ 1024/1025px ความสูงแถบจริง 80px และปุ่ม hamburger 44×44 CSS px ใน Chromium scrollbar แนวตั้งใช้พื้นที่ 15px ใน desktop metrics ของภาพที่มีการเลื่อน จึงเทียบ document width กับ visual viewport ของภาพ
- ที่ 320px หัวข้อ dialog สำหรับ counseling ตัดเป็นสองบรรทัดและปุ่มปิดวัดได้ 22×36 CSS px ต่ำกว่าเป้าหมายโครงการ การทดสอบนี้ยังไม่รวมข้อยกเว้นการเว้นระยะของ WCAG 2.5.8 ส่วน import preview ต้องเลื่อนตามแนวนอนเพื่อเห็นคอลัมน์ถัดไปและข้อความบน pagination แบ่งบรรทัด
- ตารางประวัติการคัดกรองใช้การ์ดที่ 390px และตารางที่ 768px ตาม breakpoint เดิม ภาพแต่ละบทบาทใช้ข้อมูลสังเคราะห์ตัวแทนสำหรับตรวจรูปลักษณ์เดิม

### ขอบเขตหลักฐานและงานตรวจถัดไป

- PR 01 มีภาพ baseline ของมือถือและเดสก์ท็อป ไม่มี diff ในซอร์สที่ใช้ render จึงใช้การเปรียบเทียบ Git ยืนยันว่า PR นี้แก้เฉพาะเอกสาร ภาพเป็นหลักฐานการตรวจตัวแทนของ baseline ส่วน pixel diff ก่อน–หลังใช้กับ PR ที่แก้ UI
- ภาพยังไม่ครอบคลุม wizard ตั้งค่าโรงเรียน, บทสนทนา/คำแนะนำและขั้นประเมิน/ให้กำลังใจ, ลิงก์ reset หรือคำเชิญที่ใช้ได้, query failure จากฐานข้อมูล, ทุก role ในทุก route และการเปลี่ยนสถานะหลัง mutation ให้จับภาพเพิ่มเติมก่อนเปลี่ยนส่วนนั้น
- Chrome emulation ยืนยัน layout ใน engine เดียว การทดสอบคีย์บอร์ดจริงบน iOS/Android, notch, browser chrome, gesture, screen reader, zoom และสถานะ reduced motion ต้องตรวจใน PR ที่กระทบพฤติกรรมเหล่านั้น ก่อนเริ่ม PR 02 ให้ทบทวนขอบ `lg` และภาพ UI เดิมร่วมกับเงื่อนไขของ navigation ตาม [สัญญา](mobile-experience.md#4-สัญญา-mobile-app-shell-สำหรับ-pr-02)
