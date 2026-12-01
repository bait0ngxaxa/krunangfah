# PR08 การตรวจรวมและความพร้อมก่อนปล่อยประสบการณ์มือถือ

## ขอบเขตและ baseline

`origin/main` หลัง fetch คือ `293e04a629a4572f75533803236abbc1828944ce` ตรงกับ merge PR #42 และเป็นต้นทางของ `test/mobile-experience-hardening` ชุด browser ใช้ production builds ที่ `2441ca3` สำหรับ URL ศูนย์ดูแลระบบ, `c9b1edff885c7696c2e60a0758d31c0dbb668eb5` สำหรับ browser matrix, auth และ import, `90e49a3ec3b99eed8bee259c78cc5a64936b1814` สำหรับการกู้ผลเยี่ยมบ้าน และ `166a463ef1ff6feceb0f24b19515b5409df71264` สำหรับแอปโค้ดชุดสุดท้ายรวม Analytics ใช้ `gh pr view 43 --json headRefOid,url,statusCheckRollup` เพื่อดู SHA และ checks ของ HEAD ล่าสุดของ [PR #43](https://github.com/bait0ngxaxa/krunangfah/pull/43)

| PR | ขอบเขตและหลักฐานตั้งต้น |
| --- | --- |
| 01 / #32 | [สัญญา](mobile-experience.md), [เส้นทาง](mobile-inventory.md), [ภาพอ้างอิง](mobile-visual-baseline.md) จาก `03a9597` |
| 02 / #33 | [App shell, navigation, breakpoint](mobile-shell-pr02.md) |
| 03 / #36 | [Dashboard และ layout](mobile-dashboard-pr03.md), [ผลรีวิว](mobile-dashboard-pr03-review.md) |
| 04 / #37 | [รายการและรายละเอียดนักเรียน](mobile-student-pr04.md) |
| 05 / #38 | [ใบงาน กิจกรรม แบบประเมิน และการช่วยเหลือ](mobile-care-pr05.md) |
| #40 | [การส่งคำขอสร้างบันทึกคำปรึกษาเดิมซ้ำ](../engineering/COUNSELING_CREATION_IDEMPOTENCY.md) |
| 06 / #41 | [Analytics, การนำเข้า และการจัดการ](mobile-analytics-management-pr06.md) |
| 07 / #42 | [บัญชี คำเชิญ เริ่มใช้งาน session และ callback](mobile-auth-onboarding-account-pr07.md) |
| 08 | Logout, auth contrast, URL การค้นหาศูนย์ดูแลระบบ, ชื่อช่องนำเข้า และการกู้ผลนำเข้ากับเยี่ยมบ้านที่ไม่ได้รับคำยืนยัน |

## ผลตรวจประเด็นที่ค้างและที่พบใหม่

| ID / ความรุนแรง | การทำซ้ำ สาเหตุ และผลที่ต้องการ | การแก้และหลักฐาน PR08 | ผล |
| --- | --- | --- | --- |
| A1 / สูง | ทุกบทบาทที่ออกจากระบบผ่าน navbar รวมหน้าที่กำลังเริ่มใช้งาน `LogoutButton` เดิมนำทางใน `finally` แม้ HTTP 503 และปล่อยปุ่ม pending เทสต์ baseline พบการนำทาง `/` หนึ่งครั้งหลัง 503 | รอ HTTP และ JSON ที่ยืนยัน `success: true` ก่อนเปิด `/` แบบเต็มหน้า ปลด pending ในทุกกรณี ล็อกคำขอพร้อมกัน แสดงข้อความไทยให้ตรวจการเชื่อมต่อและลองอีกครั้งเมื่อผลไม่แน่นอน [component test](../../tests/unit/components/logout-button.test.tsx) และผล Chrome ด้านล่าง | PASS |
| A2 / กลาง (หลักฐาน) | `e04921a0c3c3bb7b6ba36989b436b752dfc7a603` ตรวจ origin จากการ parse รอบแรก แล้วคืน `pathname + search + hash` จากซอร์สเก่า Next.js 16.4.5 ส่ง `router.push` ผ่าน `sequential-router-queue.js` ไปยัง `new URL(addBasePath(href), location.href)` | เพิ่ม [เทสต์ native URL](../../tests/unit/components/signin-form.test.ts) โดยใช้ hostname เดิมและ dot segment ทั้งแบบปกติและ `%2e%2e` ยืนยันว่า origin เดิมคงอยู่ใน URL รอบแรก แต่ reference ที่ serialize ถูกตีความเป็นคนละ pathname เมื่อ parse อีกครั้ง ผลหลัง PR07 คือ `/dashboard` ยืนยันกลไก normalization บนกรณี same-origin ผล before/after ของการนำทางข้าม origin ผ่าน build เก่ายังไม่มี | PASS สำหรับ native same-origin และ NOT VERIFIED สำหรับ before/after ข้าม origin |
| A3 / สูง | ปุ่ม auth พื้นเขียวและลิงก์กลับหน้าแรก รวมปุ่มออกจากระบบใน onboarding มี foreground สีขาวบนเขียว ค่า normal ต่ำกว่า 4.5:1 | ใช้ข้อความและ focus outline สีเข้มบนเขียวเดิม แสดง spinner และข้อความ loading ที่อ่านได้ ใช้ `contrastRatio` กับสี computed และ gradient endpoints ดูตารางด้านล่าง การอ่าน screen reader และ contrast input อื่นยังรอตรวจ | PASS เฉพาะปุ่ม submit และลิงก์ที่วัด |
| A4-SYS / กลาง | SYS เปิด `/admin/system` พร้อมคำค้นที่มีผลหนึ่งรายการ แล้วเปลี่ยน history เป็น URL เดิมที่ไม่มี query ผลเดิมค้างและช่องยังแสดงคำค้นเดิม `useState` ใช้ URL เฉพาะตอน mount ส่วน effect เดิมข้ามคำค้นว่าง | ใช้ URL กำหนดผลค้นหาที่ส่งจริง คงข้อความที่กำลังพิมพ์เป็น draft จนกดค้นหา ล้างผลและรายละเอียดเมื่อบริบทเปลี่ยน ทิ้งผลจากคำค้นที่หมดอายุ Chrome บันทึกก่อนแก้ `clearedQuery="โรงเรียน", staleResults=1` หลังแก้ `clearedQuery="", staleResults=0` และผ่าน Back/Forward [component test](../../tests/unit/components/system-operations-url.test.tsx) | PASS |
| A4-AN / สูง | Chrome หน่วงการโหลด RSC หลังเปลี่ยนโรงเรียน A เป็น B แล้วกดช่วงกราฟ ก่อนแก้ `TrendModeToggle` อ่าน URL โรงเรียน A และ navigation ของกราฟทับการเปลี่ยนโรงเรียน `newSchoolSelected=false`, `trend=history` | ตัวกรอง ช่วงกราฟ และ export ใช้ pending ร่วมกัน URL ยังเป็นข้อมูล authoritative หลังแก้ขณะโหลดกดเปลี่ยนช่วงกราฟไม่ได้ และ `newSchoolSelected=true` หน้าแสดงโรงเรียน B ตาม URL ทดสอบ Back/Forward, reload, ค่าโรงเรียน stale/ปีผิด/รอบผิด และ workbook โรงเรียน A จำนวน 5 แถว ดู [component test](../../tests/unit/components/analytics-trend-chart.test.tsx) | PASS สำหรับ school/trend race และกรณีที่ระบุ ส่วนทุก combination ของชั้น ปี เทอม และรอบขณะ pending ยัง NOT VERIFIED |
| A5-IM / สูง | ข้อมูลนำเข้าอาจถูกบันทึกก่อน connection ขาด แต่ `useImportPreview` แสดง “นำเข้าข้อมูลไม่สำเร็จ” เมื่อ action throw เทสต์ UI ยืนยันผลเดิม | แจ้งว่าอาจบันทึกแล้วและให้ตรวจรายการนักเรียนปี/เทอมและรอบเดิมก่อนนำเข้าใหม่ คงผลลัพธ์ validation และ partial success ที่ server ยืนยัน เทสต์ component ยืนยัน alertdialog เดียวและจำนวน action หนึ่งครั้ง Chrome ตัด response หลัง PostgreSQL เพิ่ม 1 นักเรียนและ 1 ผลคัดกรอง แล้วเห็นข้อความใหม่ | PASS สำหรับกรณี lost response ที่จำลอง |
| D-IM / กลาง | label ของปีการศึกษาและรอบไม่มี association กับ select ซึ่งเห็นใน DOM ของเทสต์เดิม | ผูก `htmlFor` กับ `useId` และตรวจชื่อ combobox ภาษาไทยใน [เทสต์ ImportPreview](../../tests/unit/components/import-preview-context.test.tsx) | PASS |
| A5-CO / สูง (regression) | การสร้างคำปรึกษาหลัง commit แต่ผลตอบกลับหาย ต้อง replay คำขอด้วย UUID เดิม | ชุด [PostgreSQL](../../tests/integration/counseling-recovery.test.ts) ผ่านตามรายงาน local ด้านล่างและรักษา receipt เดิม | PASS |
| A5-HV / สูง | ฟอร์มเยี่ยมบ้านของครูส่ง action ซ้ำได้หลัง PostgreSQL commit แต่ผลตอบกลับหาย การส่งทุกครั้งได้เลขครั้งใหม่ Chrome ที่ 390×844 บันทึกจำนวน 0 → 1 หลัง commit → 2 หลังส่งซ้ำ | ล็อกฟอร์มเดิมเมื่อผลไม่ยืนยัน โฟกัสปุ่มกลับไปตรวจรายการและรีเฟรชเทอมเดิม Chrome และ PostgreSQL ทดสอบหลังแก้ได้ 0 → 1 → 1 หลังพยายาม submit ซ้ำ กลับรายการและ reload เทสต์ [care workflows](../../tests/unit/components/care-workflows.test.tsx) ครอบคลุมการโฟกัสและจำนวน POST | PASS สำหรับฟอร์มเดิม การเปิดฟอร์มใหม่หรือการสร้างจากศูนย์ดูแลระบบยังไม่มี server replay guarantee การแก้ส่วนนั้นต้องขออนุมัติเจ้าของหากเปลี่ยน schema หรือ contract |

### Logout บน production build ในห้องทดสอบ

เส้นทางจริงคือ `LogoutButton` → `POST /api/auth/signout` → `revokeSessionToken` อัปเดต PostgreSQL แล้วลบ session cache ใน Redis → cookie `Max-Age=0`, `HttpOnly`, `SameSite=Lax`, `Secure` → โหลด `/` → ทดสอบคำขอใหม่เข้า `/settings` หรือ `/teacher-profile` ผ่าน guard ฝั่ง server การเปลี่ยนรหัสผ่านใช้เส้นทางแยกที่เพิกถอนทุก session ใน transaction ก่อนเคลียร์ cookie และกลับ `/signin` ส่วนปุ่มเพิกถอนทีละอุปกรณ์ตรวจขอบเขต user ID ใน action ของตัวเอง

| กรณี | สภาวะก่อนลองใหม่ | หลัง endpoint ตอบ 200 |
| --- | --- | --- |
| 503 ก่อนถึง handler, 390 × 844 | PASS อยู่หน้าเดิมและเห็นข้อความไทย SQL ยัง active และใช้ cookie เดิมขอหน้าได้ | PASS row revoked, cookie ถูกลบ, Back และ reload อยู่ `/signin` |
| การเชื่อมต่อขาดก่อนถึง handler, 390 × 844 | PASS สถานะเหมือน 503 | PASS ผล DB, cookie, Back และ reload |
| DB commit ก่อน response หาย, 1440 × 900 | PASS อยู่หน้าเดิมพร้อมข้อความที่ไม่ฟันธง SQL ถูกเพิกถอนแล้ว แม้ยังมี cookie คำขอ protected ใหม่กลับ `/signin` | PASS การลองซ้ำล้าง cookie และ Back/reload กลับ `/signin` |
| หมดอายุ, 390 × 844 | PASS ทำให้แถวหมดอายุและลบเฉพาะ key cache ของ fixture ก่อนยืนยันว่า server ปฏิเสธหน้า protected | PASS การกด logout จากหน้าที่เปิดอยู่เคลียร์ cookie |
| ออกจากระบบตามปกติผ่าน desktop dropdown และ onboarding ที่ 390 × 844 | PASS เรียก endpoint จริง | PASS cookie ถูกลบ แถว revoked และ Back/reload ปฏิเสธสิทธิ์ |
| กดซ้ำในรอบเดียวกัน และ body ขาดหรือผิดรูป | PASS [component test](../../tests/unit/components/logout-button.test.tsx) ตรวจหนึ่ง POST และปลดสถานะ pending | NOT VERIFIED การกดซ้ำด้วยการแตะเครื่องจริง |

### สีและการเข้าถึง

Chrome ที่ 1440 × 900 อ่าน `getComputedStyle` ของปุ่ม sign-in และลิงก์กลับหน้าแรกใน default, hover, focus, loading คำนวณด้วย [ตัวช่วยเดิม](../../lib/utils/color-contrast.ts) ค่าของ gradient แสดงช่วงจากทั้งสองขอบและยังไม่รวมการแรเงาที่ขอบ navbar

| คู่สี | Baseline | หลังแก้ |
| --- | ---: | ---: |
| ปุ่ม submit ปกติและ keyboard focus (`#00db87`) | 1.83:1 | 9.76:1 |
| ปุ่ม submit hover (`#00c078`) | 2.38:1 | 7.49:1 |
| ปุ่มและ spinner ระหว่าง loading | ประมาณ 1.42:1 เมื่อ composite opacity 0.5 บนขาวใน default | 7.49–9.76:1 ที่ opacity 1 |
| ลิงก์กลับหน้าแรกบน `#00db87`–`#00c67a` | 1.83–2.24:1 และต่ำลงใน hover เมื่อ opacity ลด | 7.96–9.76:1 ใน default, hover และ focus |
| Focus outline ใหม่ของปุ่มและลิงก์ | ปุ่มใช้เงา ring สีอ่อน ลิงก์ใช้สองชั้น | 7.96:1 ขึ้นไปกับปลาย gradient และ 17.85:1 กับขาว |
| Logout onboarding บน navbar เดิม | สีขาว opacity 0.85 และปุ่มลด opacity ขณะรอ | 7.96–9.76:1 จากคู่สี endpoint และยังสูงขึ้นเมื่อ hover ผสมพื้นขาว 15% ตรวจซอร์สและคำนวณ |

คู่สี cyan `#0bd0d9` / `#0f172a` ยังคงมีชุด [เทสต์ PR #31](../../tests/unit/utils/color-contrast.test.ts) เป้าขนาดกดของโครงการคือ 44–48 CSS px ส่วน WCAG 2.2 AA 2.5.8 กำหนด 24 CSS px โดยมีข้อยกเว้นด้านระยะห่างและประเภทองค์ประกอบ เกณฑ์ที่ใช้กับงานนี้คือ 1.4.3 สำหรับข้อความ 4.5:1 หรือ 3:1 สำหรับข้อความใหญ่, 1.4.11 สำหรับส่วนควบคุมที่เกี่ยวข้อง 3:1, 2.4.7 สำหรับ visible focus และ 4.1.3 สำหรับ status message [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

PASS สำหรับชื่อ combobox สองช่อง และวงจรเปิด/ปิด alertdialog ที่ทดสอบด้วย [component tests](../../tests/unit/components/import-preview-context.test.tsx) ซึ่งใช้ชั้นเดียวหลัง classroom context มาถึง คืน focus และคืน body overflow ใน Chrome ที่ 320×568 และ 568×320 เปิด fixture PR06 ตรวจครบ 1,000 ข้อผิดพลาดถึงแถว Excel 1001 และ 105 นักเรียนคะแนนศูนย์ถึง `PR06-0105` พร้อมรายการคำเตือนรหัสตัวเลขหนึ่งรายการ ตรวจการเลื่อนถึงแถวท้าย การเข้าถึง footer, focus ใน dialog, Escape และ body scroll หลังปิด ส่วนการอ่านประกาศด้วย VoiceOver, TalkBack และ desktop screen reader, โฟกัสครบทุก route, reflow ทั้งแอป, zoom 200%/400%, reduced motion ทั้ง workflow และการตรวจ WCAG ทุกรายการยัง `NOT VERIFIED`

## Route และ role matrix

CT คือครูประจำชั้น, SA1 คือผู้ดูแลโรงเรียนหลัก, SA2 คือผู้ดูแลโรงเรียนรอง, SYS คือผู้ดูแลระบบ ขอบเขตที่ระบุอ้างอิง [route inventory](mobile-inventory.md) และ server route guards ผลเปิด route ผ่านครอบคลุมการโหลดหน้าและ redirect ในชุด synthetic เท่านั้น

| เส้นทาง | CT | SA1 | SA2 | SYS | หลักฐานและสถานะ |
| --- | --- | --- | --- | --- | --- |
| `/`, `/signin`, `/forgot-password`, `/reset-password` | สาธารณะ | สาธารณะ | สาธารณะ | สาธารณะ | PASS Chrome เปิดโดยไม่มี session และ `/settings` กลับ `/signin` เทสต์ PostgreSQL ครอบคลุม reset แยก |
| `/invite/[token]`, `/invite/admin/[token]` | ผู้ได้รับเชิญ | ผู้ได้รับเชิญ | ผู้ได้รับเชิญ | ผู้ได้รับเชิญดูตามประเภท token | PASS หน้า token ใช้ไม่ได้ใน Chrome และ integration ของ teacher/admin invitation การครบทุก valid, expired, consumed ผ่าน UI ยัง NOT VERIFIED |
| `/teacher-profile`, `/school-setup` | โปรไฟล์ที่ยังไม่ครบ | ตั้งค่าโรงเรียนเมื่อเข้าเงื่อนไข | ตาม onboarding state | ตาม onboarding state | PASS Chrome เข้า teacher profile และออกจากระบบ และ PostgreSQL onboarding suite การตั้งโรงเรียนผ่าน wizard บนอุปกรณ์จริง NOT VERIFIED |
| `/dashboard`, `/settings` | มีสิทธิ์ | มีสิทธิ์ | มีสิทธิ์ | มีสิทธิ์ | PASS route smoke สี่บัญชี การ์ด empty/query-error และการจัดการ session อื่นแบบ end-to-end ของรอบนี้ NOT VERIFIED |
| `/students`, `/students/[id]` | ห้องรับผิดชอบและบริบทส่งต่อ | ตามโรงเรียนและบทบาท | ตามโรงเรียนและบทบาท | ตาม policy | PASS ชุด `students-class-teacher-scope`, `students-term-visibility`, `student-detail-page` และ `student-list-return` Chrome CT ใช้ fixture 52 รายการ ผ่าน dashboard → นักเรียน → ปี/รอบ/ความเสี่ยงหน้า 2 → detail → Back กลับบริบทเดิม และการเปิดนักเรียนนอกห้องไม่เปิดเผยชื่อ การตรวจ masking, คำค้น, historical และ referred ผ่าน browser หลังแก้ครบทุกบทบาทยัง NOT VERIFIED |
| `/students/[id]/help`, `/help/conversation`, `/help/guidelines`, `/help/start`, `/help/start/assessment`, `/help/start/encouragement` ภายใต้ student ID | ตาม eligibility | ตาม policy | ตาม policy | ตาม policy | PASS ชุด PostgreSQL `activity-flow` และ `activity-status-guard` การทดสอบเส้นทางทั้งหมดด้วย browser รวมการดาวน์โหลดไฟล์และ persisted reload ตาม eligibility ยัง NOT VERIFIED |
| `/analytics`, `/students/import`, `/teachers/skill` | มีสิทธิ์ตาม scope | มีสิทธิ์ตาม scope | มีสิทธิ์ตาม scope | เปิดหน้า import ได้ แต่ fixture SYS ไม่มีโรงเรียน | PASS route smoke, integration scope และ Excel output รวม SYS ดาวน์โหลด workbook โรงเรียนที่เลือก และ CT import จริง 1 นักเรียนและ 1 ผลคัดกรองที่ตรวจจาก browser และ DB |
| `/school/classes` | อ่าน | จัดการ | อ่าน | กลับ dashboard | PASS Chrome route smoke การทำ mutation และ recovery ทุกกรณีใน browser ยัง NOT VERIFIED |
| `/teachers/add` | กลับ dashboard | รายชื่อและจัดการ | รายชื่อและคำเชิญตามความสามารถ | กลับ dashboard | PASS Chrome route smoke และ `teacher-management-policy` |
| `/admin/system`, `/admin/invites` | กลับ dashboard | กลับ dashboard | กลับ dashboard | เปิดหน้า | PASS Chrome route smoke และการค้นหา system URL ส่วนการบันทึกแทนครูและสิทธิ์ทุก mutation ใน browser ยัง NOT VERIFIED |
| `/admin/users`, `/admin/data-management` | กลับ dashboard | กลับ dashboard | กลับ dashboard | ไป `/admin/system` | PASS Chrome redirect ไปปลายทาง การตรวจค่าพารามิเตอร์ legacy ทุกชุดจาก browser ยัง NOT VERIFIED |
| `/api/auth/[...nextauth]`, `/api/uploads/[...path]`, `/api/v1/exports/named-submission` | ตาม session, scope, export policy | ตาม scope | ตาม scope | ตาม scope | PASS สำหรับ browser sign-in/signout และ existing server integration การดาวน์โหลดทุกแบบพร้อมหน้าจอมือถือยัง NOT VERIFIED |
| 404 / asset metadata | ตาม route | ตาม route | ตาม route | ตาม route | NOT VERIFIED การทดสอบภาพและหน้า error รวมใน PR08 |

## ข้อมูลและ mutation หลังความล้มเหลว

| Workflow | สิ่งที่ตรวจได้ | ช่องว่าง |
| --- | --- | --- |
| คำปรึกษา | PASS PostgreSQL workflow กระทบ modal และ action จริง มีหนึ่งแถวและหนึ่ง receipt หลัง replay | การออกจาก modal หรือโหลดใหม่สูญเสีย draft ตามสัญญาเดิม |
| Import / PHQ | PASS ชุด concurrency, identity, validation, round และ Chrome ที่ตัด response หลัง PostgreSQL commit 1 นักเรียนและ 1 ผลคัดกรอง | NOT VERIFIED audit ทุกขอบเขตและการส่งซ้ำหลังตรวจข้อมูล |
| เยี่ยมบ้านและไฟล์ | PASS [integration](../../tests/integration/home-visit.test.ts) ตรวจฐานและไฟล์ทดสอบ Chrome ยืนยันฐานมีแถวเดียวหลังกลับรายการจากผลตอบกลับที่หาย | NOT VERIFIED การกู้ขั้นรูปเมื่อเปิดหน้าใหม่ และ replay ข้ามฟอร์มหรือศูนย์ดูแลระบบ |
| กิจกรรม | PASS suite สำหรับ sequencing, scope และ status guard | NOT VERIFIED หลายแท็บและผลหายหลัง commit ทุก transition |
| ส่งต่อ | PASS [referral history](../../tests/integration/referral-history.test.ts) ตรวจความคงตัวใน PostgreSQL เมื่อส่งพร้อมกัน | NOT VERIFIED การกดซ้ำหลัง response หายและรายการเดิมเปลี่ยนจาก active |
| การจัดการโรงเรียน ครู คำเชิญ | PASS route guards และ integration ที่มีอยู่สำหรับ invitation/onboarding และ mutation policy ตามชุดเทสต์ | NOT VERIFIED การส่งซ้ำหลัง commit ใน UI ของแต่ละ workflow |
| เปลี่ยนรหัสผ่านและ revoke session | PASS logout cookie และ DB ใน Chrome และ suite session เดิม | NOT VERIFIED ความผิดพลาดของ Redis พร้อมกันกับการเพิกถอนทุกอุปกรณ์ และผลหายของ password mutation |

## Browser, อุปกรณ์ และภาพ

| สภาพแวดล้อม | สถานะ |
| --- | --- |
| Chrome 158.0.8127.38 บน Windows | PASS browser engine สำหรับ route smoke, logout, ประวัติ URL ศูนย์ดูแลระบบ และ contrast ตามกรณีที่ระบุ |
| 320×568, 375×667, 390×844, 430×932, 768×1024, 1023×768, 1024×768, 1025×768, 568×320, 844×390, 1440×900 | Desktop viewport emulation บน Chrome ตรวจ dashboard มี `aria-current` และ bottom nav ต่ำกว่า 1024px, document ไม่ล้นในทุกขนาด หลักฐานแยกจากงาน deep workflow บนทุก viewport |
| Edge 158.0.4370.45 บน Windows | PASS route smoke สี่บัญชีและ viewport matrix ของ dashboard ใน Chromium แยกจาก Chrome |
| Physical iPhone/Safari กับ Android/Chrome | NOT VERIFIED ไม่มีเครื่องทดสอบในการรันนี้ |
| VoiceOver, TalkBack, desktop screen reader และ virtual keyboard | NOT VERIFIED ต้องใช้ native tools จริง |

ตรวจภาพ sign-in และ dashboard จาก PR07 baseline และ candidate ด้วย fixture ร่วมกัน ที่ 390×844 และ 1440×900 ภาพ sign-in เปลี่ยน foreground ตามขอบเขต ส่วน dashboard หลัง navbar, รูป และฟอนต์โหลดครบให้ SHA-256 ตรงกันที่ทั้งสองขนาด (`5e03c27a…`, `b6f3ca3f…`) การจับครั้งแรกหลัง resize มีภาพพื้นหลังยังโหลดไม่เสร็จ ทำซ้ำใน context ขนาดคงที่จน `decode()` เสร็จก่อนเปรียบเทียบ ภาพ sign-in ของ PR01 ที่ 390×844 ใช้เทียบ artwork และรักษา visual identity โดยมี layout ต่างตาม PR ที่อนุมัติแล้ว ไม่มี diff ใน assets, ฟอนต์, lockfile, shell styles หรือ design tokens

ผลวัดจำกัดใน Windows/loopback สำหรับ Dashboard reload สามครั้งในแต่ละขนาด `loadEventEnd` ที่ 390px baseline 189/81/78 ms เทียบ candidate ก่อนปรับ Analytics 191/78/104 ms และที่ 1440px baseline 210/125/121 ms เทียบ 172/108/95 ms จำนวน JavaScript chunks ใน production build เท่ากันที่ 61 ไฟล์ รวมขนาด raw 3,317,379 → 3,319,372 bytes (+1,993 bytes) ค่านี้วัดทั้ง build ส่วนที่ใช้จริงต่อ route, Core Web Vitals, การทดสอบ network duplication และ hydration ทุก route รวมถึง pixel diff ครบ matrix ยัง `NOT VERIFIED`

## วิธีทำซ้ำและรายการ UAT สำหรับเจ้าของ

1. สร้าง PostgreSQL 16 และ Redis 7 แยกบน loopback ตาม [คู่มือ](mobile-visual-baseline.md) และ [แนวทาง integration CI](../engineering/GITHUB_ACTIONS_INTEGRATION_CI.md) ใช้ seed และ `scripts/mobile-baseline-03a9597/seed.cjs` ใน checkout baseline เดิม เพื่อสร้างโรงเรียน ห้อง บัญชีห้าสถานะและนักเรียนทดสอบ แล้วชี้ build ของ PR07 และ PR08 ไปที่ fixture เดียวกัน ใช้ `npm run build` ตามด้วย `npm run start -- --hostname 127.0.0.1 --port <port>` ใน checkout แยกที่ไม่มี private env จากระบบจริง ตั้ง `RESEND_BASE_URL` เป็นตัวรับทดสอบในเครื่อง
2. Chrome และ Edge ให้เปิด browser context ใหม่ต่อบัญชี เริ่มจากหน้าหลัก เปิดหน้า protected โดยไม่ลงชื่อเข้าใช้ เข้าผ่าน `/signin` ไป `/settings?tab=account#security` แล้ว reload ตรวจ URL คงเดิม ใช้ URL `/school/%2e%2e/settings` เป็น callback และตรวจ path `/settings` ทำซ้ำกับ malformed และ absolute URL เพื่อยืนยัน `/dashboard`
3. เปิด `/settings` จากบัญชีทดสอบ เปิดเมนูบัญชี กำหนดให้ proxy ทดสอบตอบ 503 สำหรับ `POST /api/auth/signout` หนึ่งครั้ง ตรวจหน้าเดิมและ session ยัง active แล้วลองใหม่โดยให้ request ถึงแอป ตรวจ cookie ถูกลบและหน้า protected เข้าไม่ได้ กรณีตอบกลับหายหลัง commit ให้ proxy ส่ง POST ไปจน handler ตอบ 200 แล้วตัด response ที่ browser จะได้รับ ตรวจหน่วยบันทึก session ถูกเพิกถอนจาก PostgreSQL, cookie ยังติดอยู่, คำขอ protected ใหม่กลับ `/signin` และลอง logout อีกครั้งเพื่อล้าง cookie เดิม ทดสอบ Back, reload และเปิด URL เดิมอีกครั้ง
4. SYS เปิด `/admin/system` พร้อม `q` ที่ตรงกับโรงเรียนทดสอบและ `entityType=school` ใช้ `history.pushState(null, "", "/admin/system")` ใน Console เพื่อทดสอบ navigation ที่เปลี่ยนเฉพาะ query แล้วตรวจช่องค้นหาและผลว่าง กด Back และ Forward ตรวจช่องค้นหาและผลตรงกับ URL ทดสอบกรองขณะ request เดิมค้างและกลับจากรายละเอียด ทดสอบ Analytics ด้วยข้อมูลสองโรงเรียน สองห้อง สองเทอม สองรอบ เพื่อยืนยัน label และข้อมูลในกราฟและ workbook ตรงกันหลัง Back/Forward และ resize
5. สร้างไฟล์ `.xlsx` สังเคราะห์สำหรับ import โดยใช้ template เดิม กรอกแถวไม่ผ่าน validation 1,000 แถวร่วมกับแถวห้องผิด และอีกไฟล์มีอย่างน้อย 105 แถวที่คะแนน 0 ตามขั้นตอน [PR06](mobile-analytics-management-pr06.md) หน่วงเฉพาะผล query บริบทห้องในตัวดัก request ตรวจแต่ละ dialog เปิดตามลำดับครั้งละหนึ่งชั้น มีรายการแรก/ท้ายครบ Trap focus ด้วย Tab/Shift+Tab ตรวจ Escape การคืน focus และ document scroll แล้วตรวจ scope workbook และ DB เมื่อบันทึก
6. บน iPhone Safari และ Android Chrome ให้ใช้ staging ที่แยกข้อมูลจาก production เปิดใน portrait และ landscape ด้วย browser chrome ปกติ ลงชื่อเข้าใช้ด้วย keyboard ภาษาไทย เลื่อนฟอร์มยาวให้ช่องท้าย, ข้อความเตือน และปุ่มบันทึกอยู่เหนือ keyboard กด Back gesture จากรายละเอียดนักเรียนที่เปิดจากหน้าที่สอง ตรวจ list filter, ตำแหน่ง และข้อมูลที่มองเห็น เช็ก sticky actions, safe area/notch, native file input และ dialog เมื่อหมุนเครื่อง
7. เปิด VoiceOver และ TalkBack แล้วไล่ชื่อ tab, navigation ที่ active, ปุ่ม logout, label/required ของฟอร์ม, pending และประกาศเมื่อผลไม่ยืนยัน ตรวจ dialog ชื่อและ focus กลับไปตัวเปิด จากนั้นทำ desktop keyboard และ screen reader ซ้ำ เปิด reduced motion, ขยายข้อความ 200% และ zoom 400% ที่เทียบได้กับ 320 CSS px ตรวจว่ากด control สุดท้ายได้และไม่มีการเลื่อนเอกสารแนวนอน
8. ใน PostgreSQL สังเคราะห์ ตรวจจำนวนแถวและผลตามเทอมก่อนและหลังทุก mutation ที่ทดสอบ lost response ยืนยันคำปรึกษาใช้ receipt เดิม ทดสอบเยี่ยมบ้านทั้งสร้างรายการก่อนรูปและอัปโหลดซ้ำ ตรวจบันทึกจริงก่อนส่งใหม่ ทดสอบ referral ระหว่างรายการ active และหลังเปลี่ยนสถานะ บันทึกผลและ scope เท่านั้นในหลักฐานโดยตัด token, cookie, identifier และข้อมูลนักเรียนออก

## Verification และเกณฑ์ปล่อย

| คำสั่ง | ผลจากเครื่องทดสอบ |
| --- | --- |
| `git diff --check` และ `git diff origin/main...HEAD --check` | PASS |
| `npm run prisma:generate` | PASS exit 0, Prisma Client 6.19.3, warning เดิมเรื่อง `package.json#prisma` |
| `npm run prisma:migrations:check` | PASS exit 0, 36 migrations เทียบ `293e04a` |
| `npm run lint`, `npm run typecheck` | PASS exit 0 ทั้งคู่, lint มี warning เรื่อง full-page navigation สามตำแหน่งเดิม รวม logout ที่ใช้ `assign` เพื่อทิ้ง client router tree ที่เคยเปิด |
| `npm run test:ci` | รอบแรก exit 1, 2,155 ผ่าน / 5 ล้มเหลว จาก assertion ตัวเลือก request ใน Navbar หนึ่งเคสและ timeout migration-history สี่เคส ย้อนคืนรูปแบบ POST เดิมและรันสี่ไฟล์ที่เกี่ยวข้องผ่าน 54 เคส exit 0 |
| `npm run test:ci -- --maxWorkers=4` | PASS exit 0, 2,161 เคส / 209 ไฟล์ ลด workers หลังพบ timeout ในรอบที่รันหลายคำสั่งพร้อมกัน เทสต์ URL ใหม่ที่เพิ่มหลังเริ่มชุดเต็มผ่าน 2 เคสแยกด้วย `npm run test:ci -- tests/unit/components/system-operations-url.test.tsx` รักษา warning เดิมของ Vite config loader |
| `npm run test:integration` | PASS exit 0, 360 เคส / 48 ไฟล์ บน PostgreSQL disposable ที่ใช้ role แบบจำกัดและ marker ตาม CI src การรัน local เริ่มก่อนปรับ client จึงใช้ GitHub ยืนยัน HEAD ล่าสุดแยก |
| `npm run build` | PASS production baseline `293e04a` และ candidate `2441ca3`, `c9b1edf`, `90e49a3`, `166a463` บน PostgreSQL/Redis disposable การใช้ junction สำหรับ deps ในรอบแรกทำให้ Turbopack หาแพ็กเกจไม่เจอ หลังใช้ dependency directory ภายใน worktree build สำเร็จ |
| `npm run test:ci -- tests/unit/components/care-workflows.test.tsx` | PASS 15 เคส exit 0 หลังแก้เยี่ยมบ้าน และ `npm run typecheck` exit 0 |
| `npm run test:ci -- <ไฟล์ Analytics ทั้งหกไฟล์>` | PASS 45 เคส exit 0 ใน `analytics-filters`, `analytics-legacy-class-note`, `analytics-trend-chart`, `analytics-round-scope`, `analytics-page-class-param`, `analytics-page-filters` |

รอบแรก [Krunangfah CI run 46569950123](https://github.com/bait0ngxaxa/krunangfah/actions/runs/46569950123) ผ่าน Code Quality, Unit Tests (2,163 เคส), Full PostgreSQL Integration (360 เคส) และ Production Build บน `c9b1edff885c7696c2e60a0758d31c0dbb668eb5` ใช้ [checks ของ PR #43](https://github.com/bait0ngxaxa/krunangfah/pull/43/checks) ยืนยันผลทั้งสี่และ SHA ตรงกับ `headRefOid` หลังเพิ่มการกู้ผลเยี่ยมบ้าน, Analytics และรายงานฉบับสุดท้าย

การ rollback ทำได้ด้วย revert PR หรือย้อน release artifact โดยใช้ schema เดิม การ rollback จะนำพฤติกรรม redirect เมื่อ logout ผิดพลาด ข้อความ import เดิม การส่งซ้ำจากฟอร์มเยี่ยมบ้านเมื่อผลคลุมเครือ และการแข่งกันของ URL กลับมาด้วย session ที่ revoke แล้วจะยังไม่กลับมาใช้งาน ให้เทียบประวัติและตรวจข้อมูลก่อนส่งคำขอซ้ำหากมีการสลับ build ขณะผล mutation คลุมเครือ

**Production recommendation — NO-GO** จนกว่า UAT บน iPhone/Safari และ Android/Chrome, native keyboard, screen reader, การตรวจข้ามบริบทชั้น/เทอม/รอบที่เหลือ และการกู้ผล mutation สำคัญหลัง commit จะมีหลักฐานครบ ให้ประเมินความเสี่ยงการส่งซ้ำเมื่อเปิดฟอร์มใหม่และจากศูนย์ดูแลระบบก่อนปล่อย คำตัดสิน code review อิง SHA ล่าสุดและสี่ jobs ของ GitHub CI ตามกติกาของ repository

## PR #43 Review Remediation — F01–F04

Reviewed HEAD คือ `8bba980d339d21c9573483b30ef2fedbf35f82f4` บน `test/mobile-experience-hardening` หลักฐานด้านบนเป็นผล PR08 รอบเดิม การทดสอบ browser รอบนี้เทียบ production build ที่มีโค้ด `166a463ef1ff6feceb0f24b19515b5409df71264` ซึ่งต่างจาก reviewed HEAD เฉพาะเอกสาร กับ build `d76300df7124fd28bd04352be06f39b1c7363b0e` ใช้ Chrome 158.0.8127.38 บน Windows และ PostgreSQL 16 / Redis 7 ที่แยกบน loopback ทุกบัญชีและข้อมูลเป็น fixture สังเคราะห์ เทสต์ integration ใช้ฐานข้อมูล disposable อีกชุดและบัญชี PostgreSQL แบบจำกัดสิทธิ์ตามคู่มือ CI

| Finding | สาเหตุและการทำซ้ำ | การแก้และหลักฐาน | สถานะ |
| --- | --- | --- | --- |
| F01 / HIGH | ส่งบันทึกเยี่ยมบ้านด้วยครูในเทอมล่าสุด บังคับให้ `revalidatePath` throw หลัง transaction commit รุ่นเดิมตอบ failure แม้มีแถวแล้ว กดบันทึกซ้ำได้ PostgreSQL นับ 0 → 1 → 2 และเลขครั้งของสองรายการต่อกัน | `createHomeVisit` คืน discriminated union `success`, `rejected`, `unconfirmed` ตรวจแยกช่วงก่อน callback ของ transaction คืนค่า ช่วงที่ commit อาจเริ่มแล้ว และช่วงหลังยืนยัน commit ยังคง retry เฉพาะ constraint/serialization rejection แบบเดิม ถ้า revalidation throw หลัง commit ให้บันทึก error และส่ง ID ที่ยืนยันแล้ว โดยรักษา framework control-flow rethrow ฟอร์มเปิดให้แก้และส่งใหม่หลัง confirmed rejection เท่านั้น การทดสอบ Chrome หลังแก้ได้ 0 → 1 → 1, ID ใน response ตรงกับแถวใน PostgreSQL และเปิดขั้นเพิ่มรูป | PASS [action](../../lib/actions/home-visit.actions.ts) · [modal](../../components/student/home-visit/AddHomeVisitModal.tsx) · [PostgreSQL tests](../../tests/integration/home-visit.test.ts) · [term test](../../tests/integration/academic-term-boundaries.test.ts) · [component tests](../../tests/unit/components/care-workflows.test.tsx) |
| F02 / MEDIUM | มีประวัติ 6 รายการ เปิด `?tab=home-visits&year=<เทอม>&homeVisitPage=2&keep=synthetic` ส่ง action ถึง server แล้วตัด response ที่กำลังกลับ Chrome รุ่นเดิมยังอยู่หน้า 2 หลังรีเฟรชและไม่เห็นแถวใหม่ | ให้ HomeVisitTab คุมสถานะ recovery เรียก `getHomeVisits` หน้า 1 ด้วยตัวกรองเดียวกับ route รอผล query ก่อนแสดงรายการและลบเฉพาะ `homeVisitPage` ผ่าน native history จึงคง student, เทอม, tab, query อื่น และ fragment หลังแก้ Chrome เห็นสถานะรอใน viewport และกดเพิ่มไม่ได้ หน่วงและตัด query recovery รอบแรกแล้วกดโหลดข้อมูลใหม่ด้วยตนเอง เห็นรายการล่าสุดในหน้า 1 และหลัง reload PostgreSQL นับ 0 → 1 → 1 การทดสอบ component ครอบคลุมหน้า 1 และ 2, typed query error, การออกจาก tab และ focus | PASS [history tab](../../components/student/home-visit/HomeVisitTab.tsx) · [detail route](../../app/(protected)/students/%5Bid%5D/page.tsx) · [pagination](../../components/ui/QueryPagination.tsx) · [component tests](../../tests/unit/components/care-workflows.test.tsx) |
| F03 / MEDIUM | ใน Chrome ผู้ดูแลระบบค้นโรงเรียนสังเคราะห์ A และ B ด้วยคำค้นเดียวกัน ส่งแก้ชื่อ A ให้ PostgreSQL commit แล้วหน่วง action response เลือก B ก่อนปล่อย response รุ่นเดิมกลับไปเปิด A | แต่ละครั้งที่ committed URL scope เปลี่ยนจะได้ identity ใหม่ ใช้ลำดับ request กรองคำตอบ search, retry และ refresh ใช้ selection generation กรองผลแก้ไขและลบจากรายละเอียดเดิม ใช้ query ฝั่ง server ยืนยันว่า entity ยังตรงคำค้น และให้ staff assignment, account actions และ data management ใช้ refresh เดียวกัน หลังแก้ Chrome เห็นผลค้นหาชื่อ A ใหม่ตามฐานข้อมูล และรายละเอียดคงที่ B เทสต์ deferred ครอบคลุม A → B → A, เคลียร์คำค้น, เปลี่ยนประเภท, ลบ A ขณะเลือก B, ผลตอบกลับสลับลำดับ, error เก่า และ retry คำค้นที่ commit แล้ว | PASS [orchestrator](../../components/admin/system/SystemOperationsCenter.tsx) · [detail](../../components/admin/system/SystemDetailPanel.tsx) · [staff](../../components/admin/system/SystemStaffActions.tsx) · [staff accounts](../../components/admin/system/SystemStaffAccountActions.tsx) · [data management](../../components/admin/system/SystemDataManagementSection.tsx) · [race tests](../../tests/unit/components/system-operations-url.test.tsx) |
| F04 / LOW | หน่วง sign-in POST และ sign-out POST โดยใช้บัญชีสังเคราะห์ รุ่นเดิมใช้พื้นเขียวเดียวกันสำหรับปุ่ม sign-in ปกติและระหว่างรอ และปุ่ม logout บน onboarding ยังคงพื้นโปร่งใส ที่ 320×568 ปุ่ม logout เปลี่ยนความสูงจาก 44 เป็น 60 CSS px | ใช้พื้น emerald อ่อนและข้อความ slate เข้มที่ opacity 1 ในสถานะ disabled จำกัด hover effects ให้ control ที่กดได้ ใช้ native `disabled`, `aria-busy` และข้อความภาษาไทยระหว่างรอ ป้ายเดิมยังจองขนาดปุ่ม และ spinner ใช้ reduced-motion convention ทดสอบ computed style และ focus ใน Chrome ที่ 320×568, 390×844, 1440×900 | PASS [shared styles](../../components/auth/authStyles.ts) · [submit label](../../components/auth/AuthSubmitLabel.tsx) · [logout](../../components/auth/LogoutButton.tsx) · [auth component tests](../../tests/unit/components/mobile-auth-forms.test.tsx) |

### หลักฐานการทำซ้ำเพิ่มเติม

- F01 ใช้ fault injection เฉพาะ runtime ทดสอบ โดยครอบจุดเรียก `revalidatePath` ของ compiled home visit action สำหรับ student fixture ที่กำหนดบนทั้งสอง build และยืนยันว่ามีแถวใน PostgreSQL ก่อนตรวจผลใน Chrome ไม่มี instrumentation ใน application source ที่ส่ง เทสต์ PostgreSQL `returns the committed visit ID if path revalidation throws`, `rejects a transaction that rolls back before its callback returns` และ `keeps a lost commit acknowledgement unconfirmed and does not retry` ตรวจผลหลัง insert จริง ผล rollback เป็นศูนย์แถว ส่วน acknowledgement ที่หายหลัง commit เป็นหนึ่งแถวและเรียก transaction ครั้งเดียว เทสต์ validation, authorization และ historical term ตรวจจำนวนแถวด้วย
- F02 เริ่มด้วยประวัติเต็มหน้าและมีหน้าที่สอง ใช้ proxy ส่ง POST ถึง Next.js และตรวจแถวใหม่ก่อน reset connection ของ browser หลังคืนหน้าแรก ตรวจพบข้อความบันทึกที่ไม่ซ้ำและ ID เดิมในฐานข้อมูล ใช้ predicate ของ URL และผล query เพื่อยืนยันการจบ recovery สถานะ pending, failure และ retry มาจากผลการอ่านจริง การเปิดฟอร์มใหม่หลังตรวจรายการเป็นการสร้างคำขอใหม่โดยเจตนา
- F03 หน่วง response ของ action แก้โรงเรียนโดยให้ server ทำงานจริงก่อน จากนั้นเลือก B และปล่อย response เดิม เทสต์ component ควบคุมการสลับลำดับและตรวจชื่อผลค้นหา, รายละเอียดที่เลือก และ error ที่มองเห็น เทสต์ staff profile และ staff action เดิมยังคงผ่าน การทดสอบ race ผ่าน browser ใช้การแก้ข้อมูลโรงเรียน ผล race ของ staff assignment และ teacher profile ใช้หลักฐานจาก callback ที่ใช้ร่วมกันและ component tests
- F04 ผู้ใช้ที่เข้าผ่านคำเชิญแบบลิงก์ใช้ shared style เดียวกัน ลิงก์ไม่ผ่านสถานะ native disabled ตรวจผู้ใช้ shared submit จาก [sign-in](../../components/auth/SignInForm.tsx), [forgot password](../../components/auth/ForgotPasswordForm.tsx), [reset password](../../components/auth/ResetPasswordForm.tsx), [admin invite](../../components/auth/InviteRegisterForm.tsx) และ [teacher invite](../../components/teacher/forms/AcceptInviteForm.tsx) browser ใช้ตัวแทน sign-in และ logout onboarding ส่วน default logout variant ตรวจจากซอร์ส เพราะรุ่นนี้ไม่มี caller ที่ใช้ variant ดังกล่าว อ่านข้อยกเว้นของ inactive components และใช้ 4.5:1 เป็นเป้าการอ่านของโครงการสำหรับปุ่ม disabled ด้วย [WCAG 2.2 ข้อ 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

| ตัวอย่าง Chrome | ก่อน → หลัง |
| --- | --- |
| Sign-in พื้นปกติ `#00db87` / foreground `#0f172b` จากค่า sRGB ที่ Chrome rasterize | 9.75:1 → 9.75:1 สำหรับ default/focus และ 7.48:1 → 7.48:1 เมื่อ desktop hover |
| Sign-in disabled / loading | พื้นเขียวและเงาเดิม 9.75:1 → พื้น `#d0fae5`, ตัวอักษร `#314158`, 9.12:1 ที่ opacity 1; สีและเงา disabled คงที่เมื่อ hover |
| Logout บน onboarding disabled / loading | 8.69:1 บนพื้น gradient ที่วัดข้างข้อความ → 9.12:1 บนพื้น `#d0fae5` กับ foreground `#314158`; candidate รักษาขนาดประมาณ 109.44 × 44 CSS px ทั้ง enabled และ loading ในทั้งสาม viewport |
| Logout desktop dropdown ที่ 1440 × 900 | Disabled เดิม opacity 0.7 ให้ค่าประมาณ 4.33:1 และ 2.99:1 เมื่อ hover → 9.12:1 ทั้งสองสถานะที่ opacity 1 ขนาดคงที่ 206 × 44 CSS px; enabled 10.30:1 ปกติและ 5.09:1 เมื่อ hover ทั้งก่อนและหลัง |
| ขนาด sign-in | candidate 252 × 48, 322 × 48 และ 168.58 × 52 CSS px ตามลำดับ คงขนาดระหว่างโหลด เดิม desktop กว้าง 168.58 → 248.19 CSS px ระหว่างโหลด |

### ผลตรวจ remediation

| คำสั่ง | ผล |
| --- | --- |
| `git diff --check`, `git diff --check 8bba980` | PASS exit 0 |
| `npm run prisma:generate` | PASS exit 0, Prisma Client 6.19.3 หลังหยุด process ที่ล็อก Windows engine DLL รอบแรก exit 1 จาก EPERM มี warning เดิมเรื่อง `package.json#prisma` |
| `npm run prisma:migrations:check` | PASS exit 0, 36 migrations |
| `npm run lint`, `npm run typecheck` | PASS exit 0, warnings full-page navigation เดิม 3 รายการใน lint |
| `npm run test:ci -- --maxWorkers=4` | PASS exit 0, 2,182 เคส / 210 ไฟล์ รันก่อนปรับ focus หลัง recovery และเก็บ lint รอบสุดท้าย เทสต์ care และ system URL บน code HEAD สุดท้ายผ่านเพิ่มด้วย `npm run test:ci -- tests/unit/components/care-workflows.test.tsx tests/unit/components/system-operations-url.test.tsx` exit 0, 34 เคส / 2 ไฟล์ |
| `npm run test:integration` | PASS exit 0, 364 เคส / 48 ไฟล์, PostgreSQL restricted runner เทสต์ F01 และขอบเขตเทอมแยกผ่าน 19 เคสก่อนรันชุดเต็ม |
| `npm run build` | PASS exit 0, production build ของ code HEAD `d76300d` |

ตรวจ Code Quality, Unit Tests, Full PostgreSQL Integration และ Production Build ที่ [PR #43 Checks](https://github.com/bait0ngxaxa/krunangfah/pull/43/checks) โดยเทียบ run SHA กับ `headRefOid` ที่ดึงจาก [PR #43](https://github.com/bait0ngxaxa/krunangfah/pull/43) ผล CI ในหัวข้อก่อนหน้าเป็นหลักฐาน SHA เก่า

**Production release — NO-GO** ประตูเดิมยังมีสถานะ **NOT VERIFIED** สำหรับ iPhone/Safari, Android/Chrome, native virtual keyboard, VoiceOver, TalkBack, desktop screen reader, cross-role critical workflows และ ambiguous mutations ที่เหลือ รวมถึงการส่งเยี่ยมบ้านซ้ำข้าม tab, reload, ฟอร์มใหม่ และคำขอแยกจากกัน การ rollback ใช้ release artifact ก่อนหน้า หรือ revert ใน PR แยกตามกระบวนการเดิม schema, role policy และ session contracts ใช้ชุดเดิม แถวเยี่ยมบ้านที่ commit แล้วจะคงอยู่ ให้ตรวจประวัติหน้าแรกในเทอมเดิมก่อนสร้างรายการใหม่ถ้ามีการสลับ release ระหว่าง mutation
