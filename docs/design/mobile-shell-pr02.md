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

- ใช้ Tailwind `lg` ที่ 64rem กับแถบเดสก์ท็อป 80px และ offset เดิมของ Analytics แถบบนมือถือใช้ 64 CSS px เพื่อให้โลโก้เดิมยังอ่านได้และมีพื้นที่กดบัญชีอย่างน้อย 44 CSS px แถบล่างใช้ 4.75rem หรือ 76 CSS px ที่ค่าเริ่มต้น เพื่อให้ไอคอนและป้ายไทยเต็มมีพื้นที่สองบรรทัด
- Protected shell แบ่งพื้นที่ด้านบนตามความสูงแถบและ top safe area พื้นที่ล่างเท่ากับ bottom safe area บวกความสูงแถบเฉพาะ root ทั้ง placeholder และแถบจริงใช้เรขาคณิตเดียวกัน Document เป็นตัวเลื่อนหลัก และ `scroll-padding` ให้พื้นที่สำหรับเลื่อนมาที่จุด focus ไม่ต้องเปลี่ยน viewport metadata เดิม
- ปุ่มบัญชีและ `LogoutButton` ชุดเดียวใช้ได้ทุกขนาดจอ เมนูปิดด้วย Escape, pointer ภายนอก, focus ที่ออกนอกเมนู และเมื่อเปลี่ยน pathname หรือข้าม `lg` เมื่อปิดด้วย Escape จะคืน focus ไปที่ปุ่มบัญชี
- บนมือถือ แถบล่างอยู่ที่ชั้น 30 และแถบบนอยู่ที่ชั้น 40 กล่อง modal ที่ประกาศ `aria-modal` หรืออยู่ใน native modal top layer ทำให้ซ่อนการโต้ตอบกับ shell ชั่วคราว รวมถึงกรณีที่ modal อยู่ใน stacking context ของหน้า เช่น หน้านำเข้า Toast ใช้ตัวจัดชั้นเดิมของ Sonner ลำดับชั้นเดสก์ท็อปคงตามเดิม
- กล่องยืนยันบางตัวเดิมไม่มี focus trap หรือการคืน focus ครบ และ preview บางตัวไม่มี modal semantics การปรับ dialog และฟอร์มทั้งชุดอยู่ใน PR ถัดไป

## การถ่ายภาพ

ใช้ [ขั้นตอนแยกฐานข้อมูลและ fixture ของ PR 01](mobile-visual-baseline.md#วิธีสร้างภาพซ้ำ) รันแอปจาก worktree ของ candidate ที่ไม่มีไฟล์ environment จากระบบจริง ใช้ Chrome CDP และพอร์ต loopback ตามขั้นตอนเดิม หลังสร้าง fixture แล้วให้รันจาก worktree เดียวกับแอป

```powershell
$env:MOBILE_SHELL_CANDIDATE_SHA = (git rev-parse HEAD)
$env:MOBILE_SHELL_FIXTURES = $env:MOBILE_BASELINE_OUTPUT
node scripts/mobile-shell-pr02/capture.cjs
```

สคริปต์ตรวจ SHA และ tracked source ของ candidate ใช้ชุด capture เดิมผ่านไฟล์ชั่วคราว และพิมพ์ตำแหน่งชุด PNG และ manifest ใน directory ใหม่ทุกครั้ง ระบุชื่อ case ต่อท้ายเพื่อจับเฉพาะจุดที่ตรวจซ้ำได้

การถ่ายภาพด้วย Chromium emulation ตรวจขนาดและการจัดวาง ส่วนข้อยืนยันบนเครื่องจริงสำหรับ iOS Safari และ Android Chrome ยังต้องตรวจ safe area ที่มีค่าจริง คีย์บอร์ด แถบเบราว์เซอร์ และการแตะบนอุปกรณ์
