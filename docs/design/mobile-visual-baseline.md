# ภาพอ้างอิงและวิธีตรวจประสบการณ์มือถือ

เอกสารนี้ใช้กับ [สัญญาการออกแบบ](mobile-experience.md) และ [รายการเส้นทาง](mobile-inventory.md) ภาพอ้างอิงจากแอป local ของ baseline `03a95971e324ff3aeb055b210647141ec054a9bb` สร้างจากข้อมูลสังเคราะห์ทั้งหมด ใช้ตรวจองค์ประกอบของ UI ปัจจุบันในสภาวะที่ระบุ และเป็นฐานเทียบภาพสำหรับ PR ที่เริ่มปรับการแสดงผล

## สภาพแวดล้อม

- Chrome `158.0.8127.38` แบบ headless บน Windows ผ่าน Chrome DevTools Protocol, DPR 1, browser locale/UA ปกติ ใช้ mobile layout และ touch emulation ที่ 320–768px ใช้ desktop metrics ที่ 1023px ขึ้นไป ไม่มี device preset
- แอปรัน `npm run dev` ของ Next.js 16.4.5 บน loopback เมื่อถ่ายภาพซ่อนเฉพาะ dev toolbar ของ Next.js ผ่าน DevTools แอปใช้ asset และโค้ด UI จาก baseline
- PostgreSQL 16 และ Redis 7 ชั่วคราวบน loopback, ใช้ migrations เดิมและ `prisma/seed.ts` สำหรับปี/เทอมปัจจุบัน (2/2569) กับผู้ดูแลระบบ เพิ่ม school/class/user/student/PHQ-A แบบสังเคราะห์ในฐานชั่วคราวเดียวกัน รหัสบัตรประชาชนทุกแถวว่าง ไม่มีไฟล์หรือ session จาก production
- ชุดภาพและ manifest เก็บนอก Git ที่ `%USERPROFILE%/Desktop/Krunangfah-mobile-baseline-03a9597/` ในเครื่องที่จับภาพ `manifest.json` ระบุชื่อภาพ รายการที่ตรวจไม่สำเร็จ บทบาท เส้นทางแบบตัด ID และค่าที่วัดได้ เช่น document width และขนาด navbar ส่วน `seed.cjs` และ `capture.cjs` เป็นสคริปต์ในชุดหลักฐาน ใช้ dependencies เดิมกับ Chrome ที่ติดตั้งแล้ว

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

1. ใช้ checkout ของ baseline ที่สะอาดและ dependency จาก lockfile เดิม สร้าง PostgreSQL ทิ้งได้ในเครื่องบน loopback ให้ `DATABASE_URL` กับ `DIRECT_URL` ชี้ฐานชื่อเฉพาะสำหรับจับภาพ เช่น `krunangfah_mobile_baseline` และให้ `REDIS_URL` ชี้ Redis ชั่วคราวของงานนี้ ใช้ค่า auth, app URL และ session สำหรับ local เท่านั้น ตั้งเขตเวลา `Asia/Bangkok` และงดการส่งอีเมลจริง
2. รัน `npm exec -- prisma migrate deploy --schema prisma/schema.prisma` และ `npm exec -- tsx prisma/seed.ts` ด้วยบัญชี fixture โดเมน `example.invalid` เตรียม CT ที่มองเห็นห้อง ม.1/1, CT ห้องว่าง, SA หลักและรอง, SYS และผู้ใช้ที่ยังอยู่ใน onboarding เติมโรงเรียนหนึ่งแห่ง ห้องและ class term นักเรียนสังเคราะห์อย่างน้อยสามคน (ผลคัดกรองปัจจุบันรอบ 1 ระดับเหลืองและแดงอย่างละคน กับนักเรียนที่ยังไม่มีผล) โดยใช้รหัสทดสอบและเว้นเลขบัตรประชาชน สร้าง workbook จากคอลัมน์ template ปัจจุบันพร้อมหนึ่งแถวสังเคราะห์ในห้องที่ CT ดูแล
3. รันแอปบน loopback และเปิด Chrome โปรไฟล์แยกจากการใช้งานปกติ ใช้ Device Mode หรือ CDP ตั้ง viewport ตามตารางและบันทึก browser version, DPR, engine และ touch settings หากใช้ชุดสคริปต์ local ให้ตั้ง `MOBILE_BASELINE_PASSWORD` ใน process environment, รัน `node <evidence-dir>/seed.cjs` จาก repo ก่อนเริ่มจับภาพ แล้วรัน `node <evidence-dir>/capture.cjs` โดยใช้แอปที่ 48317 และ CDP ที่ 48318 ชื่อเคสต่อท้ายคำสั่งใช้จับซ้ำเฉพาะเคสได้
4. ถ่ายภาพ landing/auth ก่อนกรอกข้อมูลเข้าสู่ระบบ จากนั้น sign in ด้วย fixture ทีละบทบาทแล้วจับหน้าตามรายการด้านล่าง เปิด care dialog จากปุ่มจริงโดยไม่ส่งแบบฟอร์ม สำหรับ import ให้เลือก workbook เพื่อดู preview โดยไม่ยืนยันนำเข้า สำหรับภาพ loading ให้ลดความเร็วเครือข่ายและเริ่มจากการเปิดลิงก์ในแอป ถ้ามองไม่เห็นสถานะให้บันทึกว่าไม่มีหลักฐาน แยกภาพ empty, invalid input, 404 และ transient query errors ออกจากกัน
5. ตรวจว่าไฟล์ภาพและ manifest ปราศจากตัวตนจริง เลขประจำตัว ข้อมูลจากระบบจริง รหัสผ่าน session token และ URL คำเชิญที่ใช้ได้ เก็บชุดต้นฉบับนอก Git โดยใช้ชื่อ `<case>-<width>x<height>.png` ตรวจทั้งเฟรมแรก พื้นที่ด้านล่างของหน้า และภาพที่เปิด overlay ตามเคส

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
