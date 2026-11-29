# สัญญาการปรับประสบการณ์มือถือของครูนางฟ้า

Baseline ของ PR 01/08 คือ `03a95971e324ff3aeb055b210647141ec054a9bb` (`fix(ui): readable text on cyan primary buttons (#31)`) ซึ่งตรงกับ `origin/main` เมื่อเริ่มงาน สัญญานี้ใช้ร่วมกับ [PRODUCT.md](../../PRODUCT.md), [คำศัพท์โดเมน](../../CONTEXT.md), [ผลตรวจซอร์สและรายการเส้นทาง](mobile-inventory.md) และ [หลักฐานภาพและวิธีตรวจ](mobile-visual-baseline.md)

## 1. เป้าหมายผลิตภัณฑ์

ทำให้เว็บใช้งานผ่านการแตะ การเลื่อน และปุ่มย้อนกลับบนมือถือได้คล่อง ครูต้องไปถึงข้อมูลนักเรียนและงานดูแลตามสิทธิ์ได้โดยรักษาบริบทเดิม เช่น โรงเรียน ห้อง ปีการศึกษา รอบประเมิน และตำแหน่งในงานที่กำลังทำ หน้าจอ production และ assets เดิมของครูนางฟ้าเป็นต้นฉบับด้านรูปลักษณ์ เมื่อพัฒนาให้เทียบกับภาพ baseline ของซอร์สที่ตรงกันและพิจารณาความต่างจากข้อมูล fixture ก่อนตัดสินว่าเป็น regression

## 2. กติกาการรักษารูปลักษณ์

- รักษาภาพประกอบ รูปภาพ โลโก้ ไอคอน ฟอนต์ Google Sans สำหรับ Latin/Thai เนื้อหาภาษาไทย ลำดับตัวอักษร สี ไล่สี พื้นหลัง เงา เส้นขอบ และรูปทรงของปุ่มกับการ์ด ใช้ assets เดิมและคงบทบาทของภาพในแต่ละหน้า
- ปรับเฉพาะการจัดวางตามพื้นที่ เช่น ลำดับและการซ้อนคอลัมน์ ระยะห่าง ขนาดพื้นที่กด การจัดแนว ตำแหน่งเมนู วิธีเลื่อน และรูปแบบภาชนะของ dialog หรือฟอร์ม เมื่อจำเป็นต้องครอปหรือเปลี่ยนสัดส่วน ให้เทียบจุดสำคัญของภาพทั้งมือถือและเดสก์ท็อป
- ประสบการณ์เดสก์ท็อปคงเดิมจนกว่าจะได้รับอนุมัติแยกต่างหาก การย้ายเมนูบนจอแคบต้องรักษาป้าย ปลายทาง เงื่อนไขแสดงผล และสิทธิ์เดิม
- รักษา `--brand-primary: #0bd0d9` และ `--brand-on-primary: #0f172a` รวมถึงสีข้อความ ไอคอน spinner และสถานะ hover, disabled, loading และ focus ของปุ่มพื้นฟ้า รักษา [ตัวช่วยคำนวณ contrast](../../lib/utils/color-contrast.ts) และ [เทสต์ของ PR #31](../../tests/unit/utils/color-contrast.test.ts) ตลอด initiative ตรวจคู่สีจริงเมื่อย้าย control ไปยังพื้นหลังใหม่ตามเป้า WCAG AA ใน [PRODUCT.md](../../PRODUCT.md)

## 3. Breakpoint และอุปกรณ์เป้าหมาย

Tailwind ปัจจุบันใช้ base styles สำหรับจอแคบและ `sm` 40rem, `md` 48rem, `lg` 64rem, `xl` 80rem ตามค่าเริ่มต้น [Tailwind CSS](https://tailwindcss.com/docs/responsive-design) ค่าเทียบพิกเซลในตารางใช้ค่าเริ่มต้น 16px ให้ตรวจที่การขยายข้อความด้วย ดูการใช้งานจริงและ offset ของ navbar ใน [ผลตรวจซอร์ส](mobile-inventory.md#layout-และ-navigation)

| ช่วงทดสอบ | การตัดสินใจ |
| --- | --- |
| Compact mobile 320px | ตรวจข้อความและปุ่มภาษาไทยหลายบรรทัด การเลื่อนแนวตั้ง และขอบจอ เริ่มด้วย layout ฐาน |
| Standard mobile 375, 390px | ใช้ layout ฐาน ทดสอบรายการ ฟอร์ม และ dialog ในพื้นที่ที่มือเอื้อมถึง |
| Large mobile 430px | ขยายตามพื้นที่ด้วยขนาดเดิมที่เหมาะสม ช่วงนี้อยู่ต่ำกว่า `sm` |
| Tablet portrait 768px | ให้คอมโพเนนต์ใช้ `md` ตามเดิม เช่น ตารางผลคัดกรอง แถบนำทางยังอยู่ฝั่งมือถือ |
| Tablet landscape 1024px | เทียบ 1023, 1024 และ 1025px ตรวจชื่อเมนูไทย บริบทหน้าปัจจุบัน เมนูบัญชี และพื้นที่แนวตั้ง ประเมินด้วย touch และ keyboard แม้ layout ใช้แถบเดสก์ท็อป |
| Desktop 1440px | ใช้เป็นภาพอ้างอิงและตรวจการถดถอยของ CSS ร่วม |

ข้อเสนอสำหรับ PR 02 คือคงเส้นแบ่งแถบนำทางที่ `lg` แยกจาก breakpoint ของเนื้อหา ที่ 768px เนื้อหาบางส่วนใช้สองคอลัมน์หรือตารางแล้ว และยังต้องตรวจพื้นที่ของแถบเดสก์ท็อปสำหรับโลโก้ เมนู บริบทและปุ่มบัญชีที่ความกว้างดังกล่าว จุดที่ยังต้องตัดสินคือความหนาแน่นของแถบที่ 1024px บนแท็บเล็ตแนวนอนและพื้นที่ที่ bottom navigation ใช้บนแท็บเล็ตแนวตั้ง ให้ตรวจจากภาพจริงและควบคุมด้วย breakpoint เดิมจนกว่าจะมีหลักฐานและการอนุมัติเพื่อเปลี่ยน PR 01 คง CSS เดิมทั้งหมด

## 4. สัญญา Mobile App Shell สำหรับ PR 02

- **เจ้าของ layout** ให้ protected layout เป็นเจ้าของ app bar, navigation inset และการจัดชั้นของ shell ใช้ `NavbarWrapper`/ผล `hasStudents` และรายการเส้นทางของ `Navbar` จากแหล่งเดียวกับเดสก์ท็อป ใช้ `--navbar-height` เป็นแหล่งอ้างอิงความสูงด้านบนร่วมกับ content inset และ sticky filters ตรวจ `top-[80px]` และ `pt-[80px]` ก่อนแตะ token ร่วม
- **Root screens** เสนอใช้ bottom navigation กับปลายทางหลักเดิมตามลำดับ `หน้าหลัก` `/dashboard`, `นักเรียนของฉัน` `/students`, `สรุปข้อมูล` `/analytics`, `ตั้งค่าบัญชี` `/settings` ที่ 320px ให้ตรวจการตัดบรรทัดของป้ายจริง รักษา `hasStudents` สำหรับสองลิงก์กลาง รวมถึงพฤติกรรมกรณี query ล้มเหลว รักษาทางออกจากระบบและป้ายบริบทของหน้าจัดการตามเดิม ป้ายบริบทเป็นข้อมูลตำแหน่งปัจจุบัน เมนูจัดการที่เข้าผ่าน dashboard คงเส้นทางและเงื่อนไขเดิม
- **Detail และ focused screens** ใช้ app bar ที่บอกบริบทและย้อนกลับจากปลายทางเดิม เช่น detail กลับไปยังรายการพร้อม query หรือใบงานกลับไปยังหน้าเริ่มงานพร้อม `phqResultId` รักษา browser Back/Forward ให้ทำงานตาม history และให้ deep link มีปลายทางย้อนกลับที่กำหนดไว้ล่วงหน้า ใช้บริบทสั้นของงานเดิมและพัก bottom navigation เมื่ออยู่ในรายละเอียดนักเรียน งานดูแลยาว งานนำเข้า หรือขั้นยืนยันที่ต้องจดจ่อ Public, auth, onboarding และ invite ใช้ layout เดิมของแต่ละกลุ่ม
- **สถานะ active** ใช้ pathname และขอบเขต segment ตาม `matchesPath` กับข้อมูล route เดิม ให้ลิงก์ปัจจุบันมีสถานะที่ assistive technology รับรู้ได้ ใช้ URL เดิมสำหรับแท็บ ตัวกรอง และการแบ่งหน้า PR 02 รักษา Browser Back/Forward และ query ที่ลิงก์เดิมส่งได้ ส่วนการคืน page และ risk ผ่านปุ่มกลับจากรายละเอียดอยู่ใน PR 04 ตาม [ผลตรวจ navigation](mobile-inventory.md#บริบทย้อนกลับจากรายละเอียดนักเรียน)
- **ความสูงและการเลื่อน** ให้ document เป็นตัวเลื่อนหลัก หน้าจอที่มีแถบลอยเผื่อพื้นที่ให้เนื้อหาท้ายสุดและสถานะ focus ตามความสูงจริงของแถบและ safe area ใช้แถบล่างหนึ่งชุดต่อหน้า หากเปิด dialog หรือมี action bar ของงานเฉพาะ ให้ชั้นของงานนั้นกำหนดการเลื่อนและพื้นที่ด้านล่าง ทำให้ route loading, Suspense fallback และเนื้อหาจริงใช้ inset และโครงตำแหน่งเดียวกัน
- **ลำดับชั้น** เนื้อหาและ sticky filters อยู่ใต้ shell, เมนู shell อยู่เหนือ bar ตามความจำเป็น, modal และการยืนยันอยู่เหนือ shell ทั้งหมด ตรวจ toaster และข้อความผลการบันทึกตามงานให้ผู้ใช้รับรู้ได้ ต้องมีพื้นที่เหลือให้ปิดหรือยืนยัน modal ขณะคีย์บอร์ดเปิด และคืน focus กับตำแหน่งเลื่อนเมื่อปิด

PR 01 ส่งมอบเอกสารเพื่อกำหนดจุดเชื่อมนี้ การเพิ่ม token หรือ utility มีเหตุผลเมื่อ PR ที่ใช้จริงระบุเจ้าของและผู้ใช้ค่าได้

รายละเอียดที่นำไปใช้และหลักฐานการตรวจอยู่ใน [Mobile App Shell ของ PR 02](mobile-shell-pr02.md)

## 5. มาตรฐาน Layout และการโต้ตอบ

| เรื่อง | เกณฑ์การออกแบบและการตรวจ |
| --- | --- |
| พื้นที่แตะ | เป้าหมายโครงการ 44–48 CSS px เมื่อทำได้ โดยเฉพาะปุ่มไอคอน ย้อนกลับ pagination และปุ่มปิด dialog คงขนาดภาพไอคอนเดิมและเพิ่มพื้นที่กดได้ WCAG 2.2 AA 2.5.8 กำหนด 24×24 CSS px หรือข้อยกเว้นที่ระบุ เช่น การเว้นระยะ ส่วน 44×44 เป็นเกณฑ์ enhanced ระดับ AAA มีข้อยกเว้นของตัวเอง [W3C 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) · [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/) |
| ระยะและตัวอักษรไทย | ใช้ spacing ของคอมโพเนนต์เดิมและเพิ่มหรือลดตามความกว้างที่มีจริง ให้คำไทย ชื่อยาว ป้ายและ error ขึ้นบรรทัดได้ รักษาหน้าตาและสัดส่วนของ banner/card/ปุ่ม ตรวจ zoom และ text spacing คง typography, brand tokens และ focus styles ร่วม |
| ภาพ | ใช้ไฟล์และ alt เดิมตามหน้าที่ของภาพ ตรวจกล่องและจุดครอปของ `object-cover` หรือ `object-contain` ปรับ `sizes` ให้ตรงขนาด CSS จริงเมื่อแก้ layout และสงวนพื้นที่ระหว่างโหลด ตรวจภาพล้น บังข้อความ หรือหายที่ 320px และ landscape |
| Scroll | ให้หน้าหลักเลื่อนแนวตั้ง จำกัด scroll ซ้อนในตารางหรือ panel ที่จำเป็น ให้เลื่อนได้ด้วย touch และ keyboard และรักษาหัวตาราง/ความสัมพันธ์ของข้อมูล ตรวจ reflow ที่ 320 CSS px และ 400% zoom เมื่อเหมาะสม ข้อยกเว้นสองมิติใช้กับส่วนที่ต้องใช้ layout แบบนั้นเพื่อสื่อความหมาย [W3C Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) |
| Sticky actions | ใช้กับ action ที่ต้องเข้าถึงระหว่างทำฟอร์มยาว เว้นระยะท้ายเนื้อหาและตอน scroll-to-focus ให้มองเห็น field, error และปุ่มสุดท้าย ตรวจการซ้อนกับ bottom nav, dialog และคีย์บอร์ด [W3C Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) |
| Viewport และคีย์บอร์ด | ให้ความสูงยืดตามเนื้อหา ใช้ `svh` หรือ `dvh` แบบ opt-in เมื่อจำเป็นพร้อม fallback ตาม support matrix ตรวจ browser chrome และ visual viewport แยกกัน เพราะคีย์บอร์ดอาจย่อเฉพาะ visual viewport ทดสอบ field แรก/สุดท้าย การเลื่อนขณะกรอกไทย และการหมุนจอ หลีกเลี่ยง fixed-height และ global body scroll lock [CSS Values 4](https://www.w3.org/TR/css-values-4/#viewport-relative-lengths) · [MDN VisualViewport](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport) |
| Safe area | ให้ shell และ overlay จัดการขอบที่ตนเป็นเจ้าของ ใช้ค่า `env(safe-area-inset-*, 0px)` เมื่อส่วนที่แตะขอบจำเป็นต้องหลบ notch หรือ home indicator คิดระยะเพียงครั้งเดียวต่อขอบ พิจารณา `viewport-fit` แยกเมื่อมีหลักฐาน คงการ pinch zoom และทดสอบอุปกรณ์จริง [MDN env()](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/env) · [Next.js Viewport](https://nextjs.org/docs/app/api-reference/functions/generate-viewport) |
| Focus และ screen reader | รักษา skip link และ `main` ตามที่มี ใช้ native button/link และ accessible name ภาษาไทย ให้ modal มีชื่อ รับ focus เมื่อเปิด จำกัด Tab ภายใน เปิดทาง Escape ตามสถานะการบันทึก และคืน focus เมื่อปิด สำหรับอันตรายสูงให้เริ่ม focus ที่ทางเลือกที่ปลอดภัย คงสถานะ active, disabled, ข้อผิดพลาด และประกาศผลด้วย semantics ที่เหมาะสม [WAI-ARIA Modal Dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) · [WCAG 2.2](https://www.w3.org/TR/wcag/) |
| Reduced motion | คงการเคารพ `prefers-reduced-motion` ใน CSS และ JavaScript หลีกเลี่ยงการพึ่ง motion หรือสีอย่างเดียวเพื่อสื่อสถานะ ทดสอบ modal, navbar, loading, chart และ feedback ขั้นจบกิจกรรมทั้งสองโหมด [Media Queries 5](https://www.w3.org/TR/mediaqueries-5/#prefers-reduced-motion) |

## 6. การเลือกวิธีปรับคอมโพเนนต์

1. เริ่มจากปรับ CSS ขององค์ประกอบเดิม เช่น ซ้อน grid, wrap filter, หรือขยายพื้นที่กด ใช้ banner, card, tabs, button, pagination, empty และ error ที่มีอยู่
2. ใช้ dialog เดิมสำหรับการยืนยันหรืองานสั้นที่มีพื้นที่พอ พิจารณา bottom sheet สำหรับตัวเลือกตามบริบทแบบสั้น โดยต้องเปิดปิดและใช้งานได้ทั้งคีย์บอร์ดและ screen reader พิจารณาฟอร์มเต็มจอสำหรับงานยาวที่ต้องพิมพ์และมีคีย์บอร์ดบังพื้นที่ เช่น บันทึกการดูแลหรือเยี่ยมบ้าน ใช้ตัวแก้ไขและ submit handler ชุดเดิมเมื่อปรับภาชนะ
3. Pagination บนมือถือย่อได้โดยให้ข้อมูลตำแหน่งและการไปก่อนหน้า/ถัดไปยังครบ ความหมาย page/cursor และการรักษา filter อยู่ตามเดิม เลือก cards/list เมื่อข้อมูลยังอ่านได้เป็นรายรายการ ใช้ตารางและ scroll เฉพาะบริเวณสำหรับการเปรียบเทียบข้ามคอลัมน์ และรักษาช่องข้อมูล/สิทธิ์เดียวกันทั้งสองรูปแบบ
4. หนึ่ง route มี form state, validation schema, server action, policy, server query และการแปล URL ชุดเดียว Loading/error/empty เป็นผลจาก query เดียวกัน จัดวางได้ตามพื้นที่ ห้าม mount สองต้นไม้ที่มี state ซึ่งต่างฝ่ายต่างโหลดข้อมูล สมัคร subscription หรือส่ง mutation ข้อยกเว้นสำหรับหน้า desktop/mobile แยกต้องมีหลักฐานความจำเป็นทางสถาปัตยกรรมและการอนุมัติใน PR ที่เสนอ ชิ้นส่วนแสดงผลจากข้อมูลเดียวกัน เช่น ตาราง/การ์ดประวัติที่มีอยู่ เป็นจุดตรวจ DOM, a11y และต้นทุนซ้ำ

## 7. ข้อกำหนดธุรกิจและความปลอดภัย

- การอ่านและแก้ไขใช้ session และ authorization ฝั่ง server เดิม รวม RBAC, resource ownership, ขอบเขตโรงเรียน/ห้องและบทบาท, ประวัติการส่งต่อ, ข้อมูลที่ปิดใช้งาน, สิทธิ์ดูและแก้เลขประจำตัว และข้อจำกัดของ school admin หลัก การซ่อนปุ่มเป็นการสื่อสารกับผู้ใช้ การเรียก route โดยตรงและ mutation ยังต้องผ่าน guard เดิม
- รักษาความหมายปีการศึกษา เทอม รอบประเมิน การดูย้อนหลัง สถานะนักเรียน ประวัติการส่งต่อและสถานะผู้รับดูแล รวมทั้ง validation, idempotency, concurrency, pagination, cache tags/invalidation และการตอบ error ที่ปลอดภัย เช่น แยก query ไม่พบข้อมูลออกจาก query ล้มเหลว ดู [student access](../../lib/security/student-access.ts), [สถานะนักเรียน](../../lib/constants/student-status.ts), [เงื่อนไขกิจกรรม](../../lib/actions/activity/access.ts) และ [นโยบายจัดการครู](../../lib/auth/teacher-management-policy.ts)
- ห้ามเพิ่ม offline storage หรือ service worker cache สำหรับข้อมูลอ่อนไหวของนักเรียน ห้ามใช้ข้อมูลจริงใน screenshots, fixtures และหลักฐาน PR รักษาการแสดงข้อมูลตามสิทธิ์และการยืนยันตามระดับความเสี่ยงของศูนย์ดูแลระบบตาม [ADR 0019](../adr/0019-standardize-risk-based-admin-confirmation.md) กับการรักษาบริบทหลัง action ตาม [ADR 0021](../adr/0021-preserve-system-center-state-after-actions.md)

## 8. แผนส่งมอบ 8 PR

ทุก PR ที่ปรับ UI ใช้ route matrix และเทียบ screenshot ก่อน/หลังด้วยบทบาท, fixture, viewport, states และตำแหน่งเดียวกัน ตรวจเดสก์ท็อป 1440px และขอบ `lg` พร้อมกับมือถือที่เกี่ยวข้อง ทุก PR ผ่าน [Krunangfah CI ทั้งสี่งาน](../engineering/GITHUB_ACTIONS_INTEGRATION_CI.md) บน PR HEAD ล่าสุด

| PR | ขอบเขตและผลส่งมอบ | ต้องมีมาก่อน | เกณฑ์รีวิวและความเสี่ยงถดถอย | อยู่นอกขอบเขต |
| --- | --- | --- | --- | --- |
| 01 Foundation & Design Contract | สัญญา, source audit, route matrix, baseline และวิธีตรวจ | Baseline จาก main | ตรวจความครบของเส้นทางและบทบาท หลักฐานภาพและช่องว่าง ตรวจ diff ไม่มีการแก้ executable UI | CSS runtime, shell และ features ของ PR ถัดไป |
| 02 Mobile App Shell & Navigation | app bar, bottom nav, active/back state, inset, stacking, loading parity ใน protected shell | 01 และการทบทวนเงื่อนไขมือถือ/แท็บเล็ต | ตรวจ has-students/no-data/error, direct link, Browser Back/Forward และ BackButton แยกกันเพื่อจับการสูญเสีย query เพิ่ม, focus, overlays และภาพ 1023/1024/1025/1440px ทุกบทบาทที่เกี่ยวข้อง | การจัดเนื้อหา dashboard, ฟอร์ม และ dialog เฉพาะ feature |
| 03 Dashboard & Shared Layout | dashboard, search/actions, banner/header/section และ skeleton ที่มีผู้ใช้จริง | 02 | ตรวจ action ตามบทบาท, loading/empty/error, รูปเดิมและตำแหน่งภาพก่อน/หลังทั้ง mobile และ desktop | การปรับ student list/detail และ workflow |
| 04 Student List & Student Detail | รายการ, filter, pagination, profile, ผลประเมินย้อนหลัง | 02–03 | แก้และทดสอบ list → detail → BackButton ด้วย page > 1 และ risk ที่เลือก พร้อมทดสอบ Browser Back/Forward, deep link, referred/unscreened, school/class scope และปี/เทอม/รอบ, read-only และ masking เทียบภาพแถว/การ์ด/ประวัติ | UI ของงานดูแลและ Excel import |
| 05 Care & Intervention Workflows | ใบงาน, กิจกรรม, แบบประเมิน, counseling, home visit, referral | 02 และ 04 | ตรวจ latest/ย้อนหลัง/ส่งต่อ/สถานะ, guard, ไฟล์, pending/error, คีย์บอร์ดและ focus เทียบ dialog และฟอร์ม | การเปลี่ยนลำดับงาน การตรวจสิทธิ์และการจัดเก็บไฟล์ |
| 06 Analytics & Management | analytics, import/export UX, จัดการครู/โรงเรียน, ศูนย์ดูแลระบบ | 02–04 | ตรวจ URL/filter, ขอบเขตส่งออก, preview import, การยืนยันและบริบทหลัง action เทียบ chart, table และ admin detail | สัญญา workbook/export, การรวมหรือย้ายเส้นทาง admin |
| 07 Authentication, Onboarding & Account | landing/auth, reset, invitation, onboarding, settings และ session controls | 01 และผลกระทบ shell จาก 02 | ตรวจ callback, token state, ขั้น onboarding, role/isPrimary และการเพิกถอน session เทียบภาพเดิมพร้อมคีย์บอร์ดและ error | เปลี่ยนระบบ auth, session policy หรือสิทธิ์ |
| 08 Final Hardening & Release | ทดสอบข้ามบทบาทและอุปกรณ์จริง, ปิด regression, เก็บหลักฐาน release | 02–07 | ตรวจ Safari/iOS, Chrome/Android, keyboard, screen reader, zoom, reduced motion, landscape และ desktop compare | rollout ที่ขาดอนุมัติ, redesign, offline student data |

งาน PR 02–08 อยู่ในแผน รอการอนุมัติตามรอบ แผนนี้ไม่อนุญาตให้เริ่ม PR ถัดไปหรือ merge โดยอัตโนมัติ
