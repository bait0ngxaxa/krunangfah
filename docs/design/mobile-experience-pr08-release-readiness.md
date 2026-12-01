# PR08 การตรวจรวมและความพร้อมก่อนปล่อยประสบการณ์มือถือ

## ขอบเขตและ baseline

`origin/main` หลัง fetch คือ `293e04a629a4572f75533803236abbc1828944ce` ตรงกับ merge PR #42 และเป็นต้นทางของ `test/mobile-experience-hardening` ชุด browser ที่ตรวจ logout และศูนย์ดูแลระบบใช้ production build ที่ `2441ca3` การแก้ import หลังจากนั้นมีเทสต์ component แยก ดูผล GitHub ที่ SHA ของ PR HEAD ด้วย `gh pr view --json headRefOid,url,statusCheckRollup` ส่วน SHA ที่บรรจุรายงานฉบับนี้ดูด้วย `git log -1 --format=%H -- docs/design/mobile-experience-pr08-release-readiness.md`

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
| 08 | Logout, auth contrast, URL การค้นหาศูนย์ดูแลระบบ, ชื่อช่องและผลนำเข้าที่คลุมเครือ |

## ผลตรวจประเด็นที่ค้างและที่พบใหม่

| ID / ความรุนแรง | การทำซ้ำ สาเหตุ และผลที่ต้องการ | การแก้และหลักฐาน PR08 | ผล |
| --- | --- | --- | --- |
| A1 / สูง | ทุกบทบาทที่ออกจากระบบผ่าน navbar รวมหน้าที่กำลังเริ่มใช้งาน `LogoutButton` เดิมนำทางใน `finally` แม้ HTTP 503 และปล่อยปุ่ม pending เทสต์ baseline พบการนำทาง `/` หนึ่งครั้งหลัง 503 | รอ HTTP และ JSON ที่ยืนยัน `success: true` ก่อนเปิด `/` แบบเต็มหน้า ปลด pending ในทุกกรณี ล็อกคำขอพร้อมกัน แสดงข้อความไทยให้ตรวจการเชื่อมต่อและลองอีกครั้งเมื่อผลไม่แน่นอน [component test](../../tests/unit/components/logout-button.test.tsx) และผล Chrome ด้านล่าง | PASS |
| A2 / กลาง (หลักฐาน) | `e04921a0c3c3bb7b6ba36989b436b752dfc7a603` ตรวจ origin จากการ parse รอบแรก แล้วคืน `pathname + search + hash` จากซอร์สเก่า Next.js 16.4.5 ส่ง `router.push` ผ่าน `sequential-router-queue.js` ไปยัง `new URL(addBasePath(href), location.href)` | เพิ่ม [เทสต์ native URL](../../tests/unit/components/signin-form.test.ts) โดยใช้ hostname เดิมและ dot segment ทั้งแบบปกติและ `%2e%2e` ยืนยันว่า origin เดิมคงอยู่ใน URL รอบแรก แต่ reference ที่ serialize ถูกตีความเป็นคนละ pathname เมื่อ parse อีกครั้ง ผลหลัง PR07 คือ `/dashboard` ยืนยันกลไก normalization บนกรณี same-origin ผล before/after ของการนำทางข้าม origin ผ่าน build เก่ายังไม่มี | PASS สำหรับ native same-origin และ NOT VERIFIED สำหรับ before/after ข้าม origin |
| A3 / สูง | ปุ่ม auth พื้นเขียวและลิงก์กลับหน้าแรก รวมปุ่มออกจากระบบใน onboarding มี foreground สีขาวบนเขียว ค่า normal ต่ำกว่า 4.5:1 | ใช้ข้อความและ focus outline สีเข้มบนเขียวเดิม แสดง spinner และข้อความ loading ที่อ่านได้ ใช้ `contrastRatio` กับสี computed และ gradient endpoints ดูตารางด้านล่าง การอ่าน screen reader และ contrast input อื่นยังรอตรวจ | PASS เฉพาะปุ่ม submit และลิงก์ที่วัด |
| A4-SYS / กลาง | SYS เปิด `/admin/system` พร้อมคำค้นที่มีผลหนึ่งรายการ แล้วเปลี่ยน history เป็น URL เดิมที่ไม่มี query ผลเดิมค้างและช่องยังแสดงคำค้นเดิม `useState` ใช้ URL เฉพาะตอน mount ส่วน effect เดิมข้ามคำค้นว่าง | ใช้ URL กำหนดผลค้นหาที่ส่งจริง คงข้อความที่กำลังพิมพ์เป็น draft จนกดค้นหา ล้างผลและรายละเอียดเมื่อบริบทเปลี่ยน ทิ้งผลจากคำค้นที่หมดอายุ Chrome บันทึกก่อนแก้ `clearedQuery="โรงเรียน", staleResults=1` หลังแก้ `clearedQuery="", staleResults=0` และผ่าน Back/Forward [component test](../../tests/unit/components/system-operations-url.test.tsx) | PASS |
| A4-AN / กลาง (หลักฐาน) | Analytics ใช้ URL จาก `AnalyticsFilters` และ server page สร้างข้อมูลตามบริบท ปิดตัวเลือกขณะ transition ส่วน trend toggle มีเส้นทาง navigation ของตัวเอง | ชุด component/page และ PostgreSQL ครอบคลุม round, term, export scope, school/class และค่า fallback รายละเอียดของการเปลี่ยนพร้อมกันกับ trend toggle และข้อมูลที่เห็นใน browser history ยังต้องตรวจ | NOT VERIFIED สำหรับ workflow ขณะ pending และ Back/Forward |
| A5-IM / สูง | ข้อมูลนำเข้าอาจถูกบันทึกก่อน connection ขาด แต่ `useImportPreview` แสดง “นำเข้าข้อมูลไม่สำเร็จ” เมื่อ action throw เทสต์ UI ที่จำลองผลตอบกลับหายยืนยันผลเดิม | แจ้งว่าอาจบันทึกแล้วและให้ตรวจรายการนักเรียนปี/เทอมและรอบเดิมก่อนนำเข้าใหม่ คงผลลัพธ์ validation และ partial success ที่ server ยืนยัน เทสต์ component ยืนยัน alertdialog เดียวและจำนวน action หนึ่งครั้ง DB หลังตัด response ยังไม่ได้ทดสอบ | PASS สำหรับข้อความและการไม่ส่งซ้ำเอง |
| D-IM / กลาง | label ของปีการศึกษาและรอบไม่มี association กับ select ซึ่งเห็นใน DOM ของเทสต์เดิม | ผูก `htmlFor` กับ `useId` และตรวจชื่อ combobox ภาษาไทยใน [เทสต์ ImportPreview](../../tests/unit/components/import-preview-context.test.tsx) | PASS |
| A5-CO / สูง (regression) | การสร้างคำปรึกษาหลัง commit แต่ผลตอบกลับหาย ต้อง replay คำขอด้วย UUID เดิม | ชุด [PostgreSQL](../../tests/integration/counseling-recovery.test.ts) ผ่านตามรายงาน local ด้านล่างและรักษา receipt เดิม | PASS |
| A5-HV / สูง (ความเสี่ยงที่ยังต้องยืนยัน) | การสร้างบันทึกเยี่ยมบ้านออกเลขครั้งใหม่ต่อการเรียก ส่วนการอัปโหลดรูปใช้ UUID อีกชุด การสร้างจากศูนย์ดูแลระบบมีเส้นทางบันทึกแยก | ตรวจซอร์สและรัน integration เดิมสำหรับการสร้าง วันที่ เทอม รูป และเลขครั้ง ความคงตัวหลัง response หายแล้วส่งซ้ำยังเป็น release gate การรับประกัน replay ข้ามคำขออาจต้องเปลี่ยน contract หรือ schema ซึ่งต้องให้เจ้าของอนุมัติ | NOT VERIFIED สำหรับ lost response/retry |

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

PASS สำหรับชื่อ combobox สองช่อง และวงจรเปิด/ปิด alertdialog ที่ทดสอบด้วย [component tests](../../tests/unit/components/import-preview-context.test.tsx) ซึ่งใช้ชั้นเดียวหลัง classroom context มาถึง คืน focus และคืน body overflow ส่วนการอ่านประกาศด้วย VoiceOver, TalkBack และ desktop screen reader, โฟกัสครบทุก route, reflow ทั้งแอป, zoom 200%/400%, reduced motion ทั้ง workflow และการตรวจ WCAG ทุกรายการยัง `NOT VERIFIED`

## Route และ role matrix

CT คือครูประจำชั้น, SA1 คือผู้ดูแลโรงเรียนหลัก, SA2 คือผู้ดูแลโรงเรียนรอง, SYS คือผู้ดูแลระบบ ขอบเขตที่ระบุอ้างอิง [route inventory](mobile-inventory.md) และ server route guards ผลเปิด route ผ่านครอบคลุมการโหลดหน้าและ redirect ในชุด synthetic เท่านั้น

| เส้นทาง | CT | SA1 | SA2 | SYS | หลักฐานและสถานะ |
| --- | --- | --- | --- | --- | --- |
| `/`, `/signin`, `/forgot-password`, `/reset-password` | สาธารณะ | สาธารณะ | สาธารณะ | สาธารณะ | PASS Chrome เปิดโดยไม่มี session และ `/settings` กลับ `/signin` เทสต์ PostgreSQL ครอบคลุม reset แยก |
| `/invite/[token]`, `/invite/admin/[token]` | ผู้ได้รับเชิญ | ผู้ได้รับเชิญ | ผู้ได้รับเชิญ | ผู้ได้รับเชิญดูตามประเภท token | PASS หน้า token ใช้ไม่ได้ใน Chrome และ integration ของ teacher/admin invitation การครบทุก valid, expired, consumed ผ่าน UI ยัง NOT VERIFIED |
| `/teacher-profile`, `/school-setup` | โปรไฟล์ที่ยังไม่ครบ | ตั้งค่าโรงเรียนเมื่อเข้าเงื่อนไข | ตาม onboarding state | ตาม onboarding state | PASS Chrome เข้า teacher profile และออกจากระบบ และ PostgreSQL onboarding suite การตั้งโรงเรียนผ่าน wizard บนอุปกรณ์จริง NOT VERIFIED |
| `/dashboard`, `/settings` | มีสิทธิ์ | มีสิทธิ์ | มีสิทธิ์ | มีสิทธิ์ | PASS route smoke สี่บัญชี การ์ด empty/query-error และการจัดการ session อื่นแบบ end-to-end ของรอบนี้ NOT VERIFIED |
| `/students`, `/students/[id]` | ห้องรับผิดชอบและบริบทส่งต่อ | ตามโรงเรียนและบทบาท | ตามโรงเรียนและบทบาท | ตาม policy | PASS ชุด `students-class-teacher-scope`, `students-term-visibility`, `student-detail-page` และ `student-list-return` การเดินครบ pagination → detail → Back และ masking ผ่าน browser ทั้งสี่ยัง NOT VERIFIED |
| `/students/[id]/help`, `/help/conversation`, `/help/guidelines`, `/help/start`, `/help/start/assessment`, `/help/start/encouragement` ภายใต้ student ID | ตาม eligibility | ตาม policy | ตาม policy | ตาม policy | PASS ชุด PostgreSQL `activity-flow` และ `activity-status-guard` การทดสอบเส้นทางทั้งหมดด้วย browser รวมการดาวน์โหลดไฟล์และ persisted reload ตาม eligibility ยัง NOT VERIFIED |
| `/analytics`, `/students/import`, `/teachers/skill` | มีสิทธิ์ตาม scope | มีสิทธิ์ตาม scope | มีสิทธิ์ตาม scope | เปิดหน้า import ได้ แต่ fixture SYS ไม่มีโรงเรียน | PASS route smoke และชุด integration scope ส่วนกราฟ workbook export และ success import จาก browser ยัง NOT VERIFIED ในรอบนี้ |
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
| Import / PHQ | PASS ชุด concurrency, identity, validation, round และ component feedback สำหรับ response หาย | NOT VERIFIED ชุด browser ที่หยุด response หลัง commit และตรวจข้อมูลจริงพร้อม audit ทุกขอบเขต |
| เยี่ยมบ้านและไฟล์ | PASS [integration](../../tests/integration/home-visit.test.ts) ตรวจฐานและไฟล์ทดสอบ | NOT VERIFIED การสร้าง record ซ้ำหลังผลหายและการกู้ขั้นรูปเมื่อเปิดหน้าใหม่ |
| กิจกรรม | PASS suite สำหรับ sequencing, scope และ status guard | NOT VERIFIED หลายแท็บและผลหายหลัง commit ทุก transition |
| ส่งต่อ | PASS [referral history](../../tests/integration/referral-history.test.ts) ตรวจความคงตัวใน PostgreSQL เมื่อส่งพร้อมกัน | NOT VERIFIED การกดซ้ำหลัง response หายและรายการเดิมเปลี่ยนจาก active |
| การจัดการโรงเรียน ครู คำเชิญ | PASS route guards และ integration ที่มีอยู่สำหรับ invitation/onboarding และ mutation policy ตามชุดเทสต์ | NOT VERIFIED การส่งซ้ำหลัง commit ใน UI ของแต่ละ workflow |
| เปลี่ยนรหัสผ่านและ revoke session | PASS logout cookie และ DB ใน Chrome และ suite session เดิม | NOT VERIFIED ความผิดพลาดของ Redis พร้อมกันกับการเพิกถอนทุกอุปกรณ์ และผลหายของ password mutation |

## Browser, อุปกรณ์ และภาพ

| สภาพแวดล้อม | สถานะ |
| --- | --- |
| Chrome 158.0.8127.38 บน Windows | PASS browser engine สำหรับ route smoke, logout, ประวัติ URL ศูนย์ดูแลระบบ และ contrast ตามกรณีที่ระบุ |
| 320×568, 375×667, 390×844, 430×932, 768×1024, 1023×768, 1024×768, 1025×768, 568×320, 844×390, 1440×900 | Desktop viewport emulation บน Chrome ตรวจ dashboard มี `aria-current` และ bottom nav ต่ำกว่า 1024px, document ไม่ล้นในทุกขนาด หลักฐานแยกจากงาน deep workflow บนทุก viewport |
| Edge | ติดตั้งบนเครื่อง ใช้ Chromium แยกจาก Chrome |
| Physical iPhone/Safari กับ Android/Chrome | NOT VERIFIED ไม่มีเครื่องทดสอบในการรันนี้ |
| VoiceOver, TalkBack, desktop screen reader และ virtual keyboard | NOT VERIFIED ต้องใช้ native tools จริง |

ตรวจภาพ submit และ navbar ของ sign-in จาก PR07 baseline และ candidate ที่ 1440×900 ด้วย viewport เดียวกัน การแก้ที่ตั้งใจเห็นคือ foreground สีเข้มและ outline เมื่อโฟกัส ไม่มี diff ใน assets, ฟอนต์, lockfile, shell styles หรือ design tokens งานเปรียบเทียบ PR01 ใช้ภาพและ manifest ที่อยู่ใน Git เป็นหลักฐานอ้างอิง ต่างจาก candidate ในหลายจุดที่ PR02–PR07 อนุมัติแล้ว การวัด pixel diff ทั้ง route matrix, network duplication ทุกหน้า, hydration ทั้งระบบ, repeated performance traces, bundle delta และ Core Web Vitals ยัง `NOT VERIFIED`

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
| `npm run build` | PASS production baseline `293e04a` และ candidate `2441ca3` บน PostgreSQL/Redis disposable การใช้ junction สำหรับ deps ในรอบแรกทำให้ Turbopack หาแพ็กเกจไม่เจอ หลังใช้ dependency directory ภายใน worktree build สำเร็จ |

ตรวจ Code Quality, Unit Tests, Full PostgreSQL Integration และ Production Build ใน **Krunangfah CI** ของ PR ยืนยันว่า run SHA ตรงกับ `headRefOid` ก่อนเปลี่ยนสถานะ ส่วนเอกสารนี้แยกผลที่บันทึกจากเครื่องทดสอบออกจากผลที่ GitHub แนบกับ commit ดู [workflow และ runs](https://github.com/bait0ngxaxa/krunangfah/actions/workflows/full-integration.yml?query=branch%3Atest%2Fmobile-experience-hardening)

การ rollback ทำได้ด้วย revert PR หรือย้อน release artifact โดยใช้ schema เดิม ไม่มี migration หรือคำสั่ง production ใน PR08 การ rollback จะนำพฤติกรรม redirect เมื่อ logout ผิดพลาด ข้อความ import เดิม และผลค้นหาที่ค้างกลับมาด้วย session ที่ revoke แล้วจะยังไม่กลับมาใช้งาน ให้เทียบประวัติและตรวจข้อมูลก่อนส่งคำขอซ้ำหากมีการสลับ build ขณะผล mutation คลุมเครือ

**Production recommendation — NO-GO** จนกว่า UAT บน iPhone/Safari และ Android/Chrome, native keyboard, screen reader, URL navigation ที่ค้างใน Analytics และการกู้ผล mutation สำคัญหลัง commit จะมีหลักฐานครบ ให้ประเมินความเสี่ยงการส่งซ้ำของเยี่ยมบ้านและศูนย์ดูแลระบบก่อนปล่อย คำตัดสิน code review อิง SHA ล่าสุดและสี่ jobs ของ GitHub CI ตามกติกาของ repository
