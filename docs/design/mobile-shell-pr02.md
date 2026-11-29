# Mobile App Shell ของ PR 02/08

Branch เริ่มจาก `origin/main` ที่ `a2961d05f2c656685edd7dd460a85e59c6e4f365` ซึ่งเป็น merge commit ของ [PR #32](https://github.com/bait0ngxaxa/krunangfah/pull/32) ภาพอ้างอิงยังใช้ [baseline ของ PR 01](mobile-visual-baseline.md)

## โครงสร้างและเส้นทาง

Protected layout ครอบเนื้อหาเพียงชุดเดียวและคง auth, onboarding guard, session provider และ Suspense เดิม `NavbarWrapper` เรียก `hasStudents` หนึ่งครั้งแล้วส่งผลให้ `Navbar` ใช้กับรายการลิงก์ทั้งสองตำแหน่ง เงื่อนไขนักเรียนใช้ขอบเขตข้อมูลเดิมตามบทบาท ผลว่างซ่อนสองลิงก์กลาง หาก query ล้มเหลว แถบยังมีลิงก์ทั้งสี่และแจ้งว่าโหลดสถานะข้อมูลไม่สำเร็จ

| โหมด | เส้นทาง | บริบทและทางย้อนกลับ |
| --- | --- | --- |
| Root | `/dashboard`, `/students`, `/analytics`, `/settings` | App bar และลิงก์ด้านล่างตามรายการหลักเดิม |
| Detail | `/students/[id]` | ป้ายข้อมูลนักเรียนและลิงก์เดิมที่หน้าสร้างจาก query |
| Detail | `/teachers/add`, `/teachers/skill`, `/school/classes`, `/admin/system`, `/admin/invites` | ป้ายบริบทเดิม ลิงก์กลับหน้าหลักที่หน้าเดิมมี และโลโก้ที่ลิงก์ไปหน้าหลัก |
| Focused | `/students/import` | ป้ายงานนำเข้าและลิงก์กลับหน้านักเรียนใน banner เดิม |
| Focused | `/students/[id]/help` และ `conversation`, `guidelines`, `start`, `start/assessment`, `start/encouragement` ภายใต้ `help` | ป้ายขั้นตอนและลิงก์เดิมของแต่ละหน้า พร้อม `phqResultId` ในเส้นทางที่ใช้ค่านี้ |
| Redirect | `/admin/users`, `/admin/data-management` | ใช้ redirect เดิมไปศูนย์ดูแลระบบพร้อม query ตาม ADR 0013 และ 0014 |
| Unknown | เส้นทางอื่นที่อยู่ใน protected layout | App bar พื้นฐาน หน้าปลายทางจัดการข้อผิดพลาดหรือ redirect เอง |

Detail และ focused ใช้ส่วนบนร่วมกับปุ่มบัญชีและคงลิงก์ย้อนกลับในหน้าเดิมที่รู้ปลายทางที่ถูกต้อง โดยตรงจาก deep link ก็ใช้ปลายทางเดียวกัน จากรายละเอียดนักเรียน ลิงก์เดิมรักษา `school`, `class`, `year` และ `round` การคืน `page`, `risk`, `referred` และ `unscreened` ผ่านลิงก์นี้ยังเป็นงาน PR 04 ส่วน Browser Back/Forward ใช้ history ของเบราว์เซอร์ ลิงก์ใน shell ชี้ไปยังเส้นทางหลักเท่านั้น โลโก้ชี้ไป `/dashboard` จึงไม่มีการเพิ่มช่องทางเข้า `help/start` ที่อาจสร้าง activity progress

## ขนาดและลำดับชั้น

- ใช้ Tailwind `lg` ที่ 64rem กับแถบเดสก์ท็อป 80px และ offset เดิมของ Analytics แถบบนมือถือใช้ 64 CSS px เพื่อให้โลโก้เดิมยังอ่านได้และมีพื้นที่กดบัญชีอย่างน้อย 44 CSS px แถบล่างมีความสูงขั้นต่ำ 4.75rem หรือ 76 CSS px ที่ขนาดข้อความเดิม และขยายตามป้ายเมื่อข้อความต้องการพื้นที่เพิ่ม
- Protected shell คำนวณพื้นที่ด้านบนจากความสูงแถบและ top safe area เมื่อมีแถบล่างบน root, `ResizeObserver` ส่งความสูง border box ซึ่งรวม bottom safe area แล้วให้ padding ของ shell และ `scroll-padding-bottom` ช่วง placeholder ใช้ค่าขั้นต่ำ Detail และ focused เผื่อเฉพาะ bottom safe area และ document เป็นตัวเลื่อนหลัก
- ปุ่มบัญชีและ `LogoutButton` ชุดเดียวใช้ได้ทุกขนาดจอ เมนูปิดด้วย Escape, pointer ภายนอก, focus ที่ออกนอกเมนู และเมื่อเปลี่ยน pathname หรือข้าม `lg` เมื่อปิดด้วย Escape จะคืน focus ไปที่ปุ่มบัญชี
- บนมือถือ แถบล่างอยู่ที่ชั้น 30 และแถบบนอยู่ที่ชั้น 40 กล่อง modal ที่เปิดอยู่ทำให้ shell พ้นจากลำดับ focus ชั่วคราว ทั้งกรณีที่ modal อยู่ในเนื้อหาหน้าและกรณีที่อยู่ใน portal ใต้ `body` Toast ใช้ตัวจัดชั้นเดิมของ Sonner ลำดับชั้นเดสก์ท็อปคงตามเดิม
- กล่องยืนยันบางตัวเดิมไม่มี focus trap หรือการคืน focus ครบ และ preview บางตัวไม่มี modal semantics การปรับ dialog และฟอร์มทั้งชุดอยู่ใน PR ถัดไป

## การถ่ายภาพ

ใช้ [ขั้นตอนแยกฐานข้อมูลและ fixture ของ PR 01](mobile-visual-baseline.md#วิธีสร้างภาพซ้ำ) รันแอปจาก worktree ของ candidate ที่ไม่มีไฟล์ environment จากระบบจริง ใช้ Chrome CDP และพอร์ต loopback ตามขั้นตอนเดิม หลังสร้าง fixture แล้วให้รันจาก worktree เดียวกับแอป

```powershell
$env:MOBILE_SHELL_CANDIDATE_SHA = (git rev-parse HEAD)
$env:MOBILE_SHELL_FIXTURES = $env:MOBILE_BASELINE_OUTPUT
node scripts/mobile-shell-pr02/capture.cjs
```

สคริปต์ตรวจ SHA และ tracked source ของ candidate ใช้ชุด capture เดิมผ่านไฟล์ชั่วคราว และพิมพ์ตำแหน่งชุด PNG และ manifest ใน directory ใหม่ทุกครั้ง ระบุชื่อ case ต่อท้ายเพื่อจับเฉพาะจุดที่ตรวจซ้ำได้

## ผลตรวจด้วยเบราว์เซอร์

ใช้ Chrome 158.0.8127.38 ผ่าน CDP ที่ DPR 1 และ fixture สังเคราะห์เดิมของ PR 01 ครอบคลุมครูประจำชั้นที่มีและไม่มีนักเรียน ผู้ดูแลโรงเรียนหลัก และผู้ดูแลระบบ แอป candidate รันกับ PostgreSQL 18.6 และ Redis 8.0.5 แบบชั่วคราวบน loopback เทียบกับ PostgreSQL 16 และ Redis 7 ในชุด baseline

| กลุ่ม | ผลตรวจ |
| --- | --- |
| Dashboard | ถ่ายครบ 320×568, 375×667, 390×844, 430×932, 768×1024, 1023×768, 1024×768, 1025×768, 1440×900 และแนวนอน 568×320 |
| แถบมือถือ | ที่ 320px ป้ายไทยทั้งสี่อยู่ในขอบพื้นที่กด แต่ละลิงก์วัดได้ 78×67px ตรวจเมนูบัญชี แนวตั้งและแนวนอน การข้าม `lg` และการสลับ visibility ของแถบทั้งสอง |
| เส้นทาง | ถ่าย Student List, Analytics, Settings, Student Detail, งานช่วยเหลือและหน้าเริ่มกิจกรรม, Import, Teacher/School Management, System Center, Invites และ legacy redirects |
| ข้อมูลและการโหลด | ถ่ายกรณีไม่มีนักเรียน, route loading ของ Students และ Navbar Suspense fallback ที่ 390px ทดสอบล็อกรอและยกเลิกเฉพาะ count query ในฐาน fixture เมื่อ query ล้มเหลวลิงก์กลับมาครบสี่รายการ ความสูง 64px/76px เท่ากันระหว่าง placeholder และแถบจริง |
| Modal | ถ่าย Counseling และ Import Error บนมือถือและเดสก์ท็อป ใน Counseling ที่ 320px focus แรกอยู่นอก dialog เหมือนหลักฐาน baseline |
| Desktop | เปรียบเทียบพิกเซล 80 แถวแรกกับ baseline แล้วตรงกันใน Dashboard ที่ 1024px และ 1440px รวมถึง Analytics และ System Center ที่ 1440px ถ่าย Analytics หลังเลื่อนเพื่อดู sticky filter ด้วย |

- [Dashboard 320px ก่อนและหลัง](mobile-shell-pr02/dashboard-mobile.webp) ภาพซ้ายเป็น baseline และภาพขวาเป็น candidate
- [Dashboard และ System Center บนเดสก์ท็อป](mobile-shell-pr02/desktop-nav.webp) แต่ละคู่เรียง baseline แล้วตามด้วย candidate
- [ตัวอย่างสถานะมือถือ](mobile-shell-pr02/mobile-states.webp) จากซ้ายคือเมนูบัญชี รายละเอียดนักเรียน Import Error และ query error

การถ่ายภาพด้วย Chromium emulation ตรวจขนาดและการจัดวาง ส่วนข้อยืนยันบนเครื่องจริงสำหรับ iOS Safari และ Android Chrome ยังต้องตรวจ safe area ที่มีค่าจริง คีย์บอร์ด แถบเบราว์เซอร์ และการแตะบนอุปกรณ์

Chrome ยืนยัน Browser Back/Forward ของ URL ตัวกรองแยกจากลิงก์ย้อนกลับในหน้า การคง query ของแท็บและ pagination และการคงค่าแบบฟอร์มเมื่อข้าม `lg` การกด Escape คืน focus ให้ปุ่มบัญชี ส่วน Import Error ที่อยู่ใน portal กันปุ่ม shell จากทั้ง focus และ pointer เมื่อออกจากระบบจากหน้านำเข้า เบราว์เซอร์ส่งคำขอ sign-out ครั้งเดียวและกลับหน้าแรก Analytics บนเดสก์ท็อปคงตำแหน่ง sticky ที่ 96px ขณะเลื่อน

เมื่อเปิดรายละเอียดนักเรียนด้วยปีการศึกษาและรอบหลายครั้งหลัง cache อุ่น พบ `date.getTime is not a function` ใน `resolveAcademicTermScope` ทั้งบน baseline และ candidate เทสต์ของ Student Detail ยืนยันปลายทาง `/students` เมื่อเปิดตรงและการคง `school`, `class`, `year`, `round` ใน href ข้อผิดพลาดเกี่ยวกับวันที่จำกัดการตรวจเบราว์เซอร์ของกรณี cache อุ่น

## ผลตรวจหลังรีวิว PR #33

เทียบกับ reviewed HEAD `d3293fba4d7cbbcb5fea7c5ea5c2f0dd82cd9c5c`

| Overlay ที่ตรวจจากซอร์ส | สัญญาณที่ shell ใช้ |
| --- | --- |
| กล่องยืนยันส่วนกลาง, Admin Staff Account และ Admin Data Management | `aria-modal` ขณะเปิด |
| Counseling, Home Visit, Home Visit Photo Viewer, Teacher Referral และ Referral Form | `aria-modal` ใน modal ที่ render ผ่าน portal |
| Worksheet Preview, Import Error, Import Result และ Import Confirmation | `aria-modal` บน overlay ที่เปิดอยู่ |
| Student Profile Edit และ Activity Workspace Uploaded-file Preview | `data-mobile-shell-overlay` บน backdrop ที่ render เฉพาะขณะเปิด |

ตัวตรวจยังรองรับ `dialog:modal` และข้าม element ที่มี `hidden` หรือ `aria-hidden="true"` รวมถึงลูกของ element เหล่านั้น เมนูบัญชีและเมนูตัวเลือกกิจกรรมใช้พฤติกรรม popover ตามเดิม งาน focus trap และการปรับฟอร์มของ legacy dialogs อยู่ใน PR 05 และ PR 06

Chrome CDP ยืนยันว่าก่อนแก้ ทั้ง Profile Edit และ Activity Preview เปิดให้ปุ่มบัญชีรับ focus และ Shift+Tab ยังไปถึง shell หลังแก้ ตรวจว่าปุ่ม shell รับ focus ไม่ได้ขณะ overlay เปิด และกลับมาใช้งานได้หลังปิดทั้งสองกรณี ตรวจ Activity Preview ที่ 1440px และ marker ภายใต้ ancestor ที่มี `hidden` ด้วย [ภาพ overlay ก่อนและหลัง](mobile-shell-pr02/review-overlay-focus.webp)

### ทำซ้ำการตรวจข้อความ

ใช้ Chrome CDP กับ fixture แยกเหมือนการตรวจข้างต้น เปิด Settings ที่ 320×568, 390×844 และ 568×320 ใช้ครู `teacher` เพื่อทดสอบสี่ลิงก์และ `other` เพื่อทดสอบสองลิงก์ สำหรับ query error ให้ล็อกตาราง students ใน PostgreSQL fixture ชั่วคราวจน count ของ Navbar รอ lock แล้วส่ง `pg_cancel_backend` เฉพาะ backend ที่รอ count นี้ จากนั้นตรวจข้อความแจ้งเตือนพร้อมลิงก์สี่รายการ

ตรวจสี่แบบต่อ viewport และสถานะ ได้แก่ ขนาดเดิม, 200% แบบ text-only (จาก 13 เป็น 26 CSS px), text spacing และใช้ทั้งสองอย่างพร้อมกัน ใช้กฎทดสอบด้านล่างกับ app shell และเลือกเปิดทีละชุด ไม่มี paragraph ภายในลิงก์ ส่วน margin ทดสอบกับข้อความแจ้งเตือนที่อยู่ในย่อหน้า

```css
/* 200% text-only */
.mobile-bottom-nav a { font-size: 1.625rem !important; }

/* Text spacing */
.mobile-bottom-nav a, .mobile-bottom-nav a span {
    line-height: 1.5 !important;
    letter-spacing: .12em !important;
    word-spacing: .16em !important;
}
.protected-shell > p { margin-block-end: 2em !important; }
```

วัดกรอบข้อความทุกบรรทัดเทียบกับลิงก์และ viewport ตรวจพื้นที่กดขั้นต่ำ 44×44px และเทียบ `scroll-padding-bottom` กับกรอบแถบ หลังเลื่อนมาที่ control สุดท้ายใน Settings ให้ focus แล้วตรวจว่าขอบล่างของ control อยู่เหนือแถบ [WCAG 2.2 Resize Text](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html) · [WCAG 2.2 Text Spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html)

Chrome 158.0.8127.38 ผ่านครบ 36 กรณี เทียบกับ 15 กรณีที่ป้ายล้นกรอบหรือทับพื้นที่ไอคอนก่อนแก้ ความสูงที่วัดได้อยู่ที่ 76–160px เมื่อมีสี่ลิงก์ทั้งแบบปกติและ query error และ 76–82px เมื่อมีสองลิงก์ ที่ 390px ขนาดข้อความ 200% พร้อม text spacing และ bottom safe area จำลอง 24px ให้แถบและ inset 184px จากเดิม 160px กด Tab ไปยัง control ที่เริ่มอยู่หลังแถบแล้ว control เลื่อนพ้นแถบ [ภาพขยายข้อความก่อนและหลังที่ 320px](mobile-shell-pr02/review-text-resize.webp)

บันทึกข้อผิดพลาด Date/cache และเงื่อนไข cold/warm แยกไว้ใน [Issue #34](https://github.com/bait0ngxaxa/krunangfah/issues/34)
