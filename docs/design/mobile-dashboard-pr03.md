# Dashboard และ shared layout ของ PR 03/08

เริ่มจาก `origin/main` ที่ `f87704ade490d38a18c4ecf8cab7ff62e9a9beec` หลังตรวจว่า PR #32, #33 และ #35 รวมแล้วและ issue #34 ปิดแล้ว ใช้ [ภาพต้นฉบับของ PR 01](mobile-visual-baseline.md) ที่ `03a95971e324ff3aeb055b210647141ec054a9bb` ตรวจอัตลักษณ์ และใช้ `f87704a` เปรียบเทียบเฉพาะผลของ PR 03 ดูภาพบนมือถือของสองช่วงก่อนหน้าได้จาก [รายงาน PR 02](mobile-shell-pr02.md)

## สิ่งที่วัดได้และการปรับ

| ส่วน | ผลตรวจและวิธีปรับ |
| --- | --- |
| Banner | เดิมสูง 353px ที่ 320px และ 461px ที่ 640px สำหรับ fixture นี้ ใช้ภาพเดิมขนาด 208px ใต้ `sm` และ 288px ในคอลัมน์ข้างข้อความช่วง `sm` ถึงก่อน `lg` กรอบใช้สัดส่วนจริง 1920:1080 และ `sizes` ตรงกับขนาดแสดงผล หน้าสูงขึ้นได้ตามข้อความและป้ายปีการศึกษา |
| Header | เดิมใช้ภาพโปรไฟล์ขนาด 120px และเรียงภาพ ข้อมูลครู และสถิติเต็มบรรทัดตามแนวตั้ง ที่จอแคบใช้ภาพเดิมในกรอบเหลืองขนาด 64px ข้างข้อมูลครู แล้วให้สถิติทั้งชุดตัดแถวตามพื้นที่ ใช้สี ไอคอน ข้อความ และสถิติเดิมทั้งสอง variant |
| การ์ด | กรอบภาพในการ์ดพัฒนาทักษะตัดกับกรอบข้อความใน baseline ที่ 320–639px จัดกรอบภาพใน flow ที่จอแคบและกันที่ให้ลูกศรในลิงก์เดิม แสดงคำอธิบายเดิมของการ์ดนักเรียนให้เห็นบนมือถือ ลิงก์และกรณีว่างยังใช้เงื่อนไขเดิม |
| ค้นหา | เดิมรายการมากกว่าหกรายการเปิดพื้นที่เลื่อนย่อยและใช้ fade ที่ท้ายรายการ ใต้ `lg` ใช้ document scroll โดยคงรายการและ SWR instance เดิม ผลลัพธ์ใช้ปุ่มเดิมพร้อมระยะเลื่อนให้ focus เห็นเหนือแถบล่าง ขยายช่องค้นหาและปุ่มล้างบนมือถือ เมื่อกดล้างคืน focus ไปช่องค้นหา ผู้ดูแลระบบเห็นข้อความคำแนะนำเดิมแบบขึ้นบรรทัดได้ |
| Loading | หน้า route loading กับ Dashboard Suspense ใช้ skeleton เดียวกัน กรอบรูป banner ใช้ 16:9 และช่องค้นหาสำรองพื้นที่สำหรับสถานะเริ่มต้นบนมือถือ คงสถานะ `role=status` และไม่มี placeholder ที่กดได้ |

ใช้ `sm` เดิมสำหรับการ์ดและ `lg` เดิมของแถบนำทาง ใช้ padding และพื้นที่เลื่อนจาก protected layout ของ PR 02 ภาพ Dashboard ทั้งหกชุด, พื้นหลัง `/image/login_bg.webp`, โลโก้/ภาพบัญชีที่มาจาก shell และฟอนต์เดิมยังใช้ไฟล์เดิม ไม่มี diff ใน `public/` หรือในโค้ด shell, server actions, RBAC, Prisma, API, cache หรือ CI

## การใช้งานคอมโพเนนต์ร่วม

`PageBanner` ใช้บน Dashboard, Students, Student Import, Teacher Skill และ Analytics (สองตำแหน่ง) Dashboard เป็นผู้ใช้ `compactMobile`, `imageDimensions` และ `imageSizes` ที่เพิ่มมาเพียงรายเดียว ค่าเริ่มต้นของผู้ใช้อื่นคงขนาด พื้นหลัง ภาพ และลิงก์ย้อนกลับเดิม ตรวจเบราว์เซอร์ที่ 390px ครบทั้งสี่หน้าของผู้ใช้ค่าเริ่มต้น ภาพ Student Import ตรงกันทุกพิกเซล Teacher Skill ต่างที่ iframe วิดีโอ ส่วน Students และ Analytics มีความต่างเล็กน้อยในส่วนแถบนำทาง ขอบจอ หรือเนื้อหาใต้ banner กรอบและการวางข้อความ/ภาพของ banner ตรงกัน

`PageHeaderCard`, `SectionCard`, `BackButton`, `Button`, `Skeleton` และ `QueryErrorState` ใช้สัญญาเดิม เปลี่ยนขนาดเฉพาะ skeleton ที่ Dashboard เรียก `ActionCard` สำหรับกรอกประวัติครูมีเป้ากดขั้นต่ำ 44px และ focus เดิม จึงใช้การจัดวางเดิม

## หลักฐานเบราว์เซอร์

ใช้ Chrome 158.0.8127.38 headless ผ่าน CDP ที่ DPR 1, PostgreSQL 16 และ Redis 7 แบบชั่วคราวบน loopback ใช้ชุด fixture ของ PR 01 เพิ่มนักเรียนสังเคราะห์ให้ค้นได้ 10 รายการ เพิ่มชื่อครู/โรงเรียนและนามสกุลนักเรียนภาษาไทยแบบยาว และกำหนดรหัสเลขสมมติให้ทดสอบสิทธิ์ค้นหา

- ตรวจครูประจำชั้นที่ 320×568, 375×667, 390×844, 430×932, 639/640/641×900, 767/768/769×1024, 1023/1024/1025×768, 1440×900 และ 568×320 ความกว้าง document ตรงกับพื้นที่ viewport ที่ใช้งานได้ ส่วนต่าง 15px บนเดสก์ท็อปตรงกับ scrollbar ของ Windows
- ที่ 320px banner ลดจาก 353 เป็น 305 CSS px และความสูง document จาก 2,341 เป็น 2,012 CSS px ที่ 390px document ลดจาก 2,173 เป็น 1,843 CSS px ทุกความกว้างใต้ `lg` ที่ทดสอบไม่มีกรอบภาพตัดกับกรอบข้อความใน banner หรือการ์ด ที่ `lg` ขึ้นไปเก็บตำแหน่งภาพโปร่งใสและข้อความเดิมของ desktop banner
- เทียบภาพ RGB ที่ 1440×900 สามตำแหน่งเลื่อน ได้แก่ ต้นหน้า ช่วงการ์ด และท้ายหน้า พิกเซลตรงกันทั้งสามคู่ ขนาดการ์ดและความสูงเอกสารที่ 1024/1025/1440px ตรงกัน
- ที่ 320px ตรวจครูประจำชั้นมี/ไม่มีนักเรียน ผู้ดูแลโรงเรียนหลักและไม่หลัก และผู้ดูแลระบบ รักษาศูนย์ดูแลระบบ คำเชิญ จัดการครูและชั้นเรียน นำเข้า พัฒนาทักษะ รายชื่อนักเรียน และสรุปผลตามเงื่อนไขเดิม เปิด Dashboard ด้วยบัญชีที่ยังไม่มีประวัติครูแล้วไปที่ `/teacher-profile` ตาม guard เดิม
- ทดสอบค้นหาภาษาไทย ผล 10 รายการ ค้นไม่พบ และล้างคำค้น ข้ามจาก 320px ไป 568px แนวนอนและ 1024px คำค้นกับผลลัพธ์ยังอยู่ ที่ 568×320 กด Tab ไปผลลัพธ์สุดท้ายและเห็น focus ring ขอบปุ่มอยู่เหนือแถบนำทางประมาณ 8px ค้นด้วยรหัสสมมติพบหนึ่งรายการเฉพาะผู้ดูแลระบบ ครูประจำชั้นได้สถานะไม่พบ
- ที่ 320px ทดสอบข้อความ 200% ร่วมกับ line-height 1.5, letter spacing .12em, word spacing .16em และระยะท้ายย่อหน้า 2em โดยใช้ CSS override กับข้อความใน Dashboard ความกว้าง document เท่ากับ 320px และกรอบภาพพ้นข้อความ เปิด reduced motion แล้ว animation ของ banner หยุด ช่องค้นหาวัดได้ 54px ที่ขนาดข้อความเดิม และปุ่มล้าง 44 CSS px จาก utility ของโปรเจกต์ เป้ากด 44–48 CSS px เป็นเป้าด้านการใช้งาน ส่วน WCAG 2.2 SC 2.5.8 ใช้ 24×24 CSS px หรือเข้าเงื่อนไขข้อยกเว้น [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

ภาพสำหรับรีวิว

- [ครูที่ 320px ก่อนและหลัง](mobile-dashboard-pr03/teacher-320.webp) ซ้าย baseline ขวา candidate เรียงช่วงต้นหน้า การ์ด และท้ายหน้า
- [เดสก์ท็อปที่ 1440px ก่อนและหลัง](mobile-dashboard-pr03/desktop-1440.webp) ซ้าย baseline ขวา candidate เรียงช่วงต้นหน้า การ์ด และท้ายหน้า
- [บทบาทอื่นที่ 320px](mobile-dashboard-pr03/roles-320.webp) เรียงผู้ดูแลโรงเรียนหลัก ผู้ดูแลโรงเรียนไม่หลัก ผู้ดูแลระบบ และครูที่ไม่มีนักเรียน
- [Focus ที่ผลค้นหาสุดท้ายในแนวนอน](mobile-dashboard-pr03/keyboard-search-landscape.webp)
- [Skeleton ระหว่างรอข้อมูลปีการศึกษาและสถานะค้นหาล้มเหลว](mobile-dashboard-pr03/loading-search-error.webp)

ทำซ้ำจาก worktree ที่ไม่มี environment จริงตาม [ขั้นตอน PostgreSQL, Redis และ Chrome ของ PR 01](mobile-visual-baseline.md#วิธีสร้างภาพซ้ำ) เทียบสอง checkout หลังยืนยัน `git rev-parse HEAD` เท่ากับ SHA ของ baseline หรือ SHA ของ candidate ที่จะตรวจ เรียก `node scripts/mobile-shell-pr02/capture.cjs dashboard dashboard-landscape` โดยตั้ง `MOBILE_SHELL_CANDIDATE_SHA` ให้ตรงกับ checkout นั้น ใช้พอร์ตและข้อมูล fixture เดียวกัน แยก Chrome profile สำหรับแต่ละชุด สำหรับการวัดรอบนี้ตรวจ candidate จาก patch บน baseline worktree โดยเทียบ byte ของ diff เฉพาะ `app/` และ `components/` กับ patch ต้นทาง SHA-256 `a685aff61d3099dca3ba9064f8a0a1b3b0dbc1eb27e855315a98f1a55b288b2b` ถ่ายภาพเพิ่มที่ตำแหน่งลิงก์การ์ดแรกกึ่งกลางจอและจุดสุดท้ายของ document การปรับครั้งสุดท้ายจำกัดที่การแสดง fade เมื่อผลค้นหาเปลี่ยนจาก document scroll ไปยังแผงเลื่อนฝั่งเดสก์ท็อป (SHA-256 ของ patch UI ฉบับสุดท้าย `b41e0a37621f441654c68100ea66c095c35593102d45e15744808551b0c0c6b0`)

## การตรวจพฤติกรรมและข้อจำกัด

- เพิ่ม `dashboard-mobile.test.tsx` สำหรับบทบาท ลำดับ/ป้าย/ปลายทาง card, header ทั้งสองแบบ, ค่าเริ่มต้นของ PageBanner และวงจรค้นหา รวมถึง loading, empty, forbidden, transient error และ retry เพิ่ม `dashboard-page.test.tsx` สำหรับ skeleton, ปีการศึกษาจริง ค่าตัวเลขขนาดใหญ่ ข้อความไทยยาว ความล้มเหลวของสอง query และ fallback เมื่อไม่พบประวัติครู
- ใน Chrome ทำให้ query ปีการศึกษาและ query ค้นหารอ lock ใน PostgreSQL fixture แล้วส่ง cancel เฉพาะ query ที่รอ ตรวจ skeleton ระหว่างรอปีการศึกษา, loading ระหว่างค้นหา, กล่องแจ้งข้อผิดพลาด และการกด retry จนได้ข้อมูลอีกครั้งทั้งสองกรณี ส่วนความล้มเหลวของ Dashboard data query และหน้า forbidden ตรวจผ่าน Vitest
- ตรวจ regression ของ navigation, mobile shell overlays, cyan contrast, Dashboard cache/query, student search authorization/scope, academic-year actions และผู้ใช้ PageBanner ใน Students/Analytics
- `git diff --check` และ `npm run typecheck` ผ่าน `npm run lint` สำเร็จโดยพบ warning เดิมสามรายการ การรัน Vitest แบบเจาะจงผ่าน 152 เทสต์จาก 14 ไฟล์ หลังปรับ test types และชื่อที่เข้าถึงได้ ตรวจซ้ำ 18 เทสต์ Dashboard ผ่าน
- ข้อจำกัดของ Chrome emulation คือคีย์บอร์ดและการพิมพ์ไทยบน iOS Safari/Android Chrome จริง, browser chrome, safe area จริง และ screen reader ยังไม่ได้ตรวจ การซ้อน viewport ที่ 320px และการขยายข้อความในรายงานใช้การจำลอง CSS
- สีของหัวข้อสีฟ้า ป้ายปีการศึกษาพื้นเขียว และหัวข้อค้นหาสีขาวบนพื้นเขียวใช้คู่สีเดิม รายงานนี้ตรวจ regression ของ contrast ปุ่ม cyan และ layout เท่านั้น การตรวจคู่สีเดิมของ Dashboard ทั้งหน้าแยกจาก PR นี้
- PR 04 รับผิดชอบการปรับ Student List และ Student Detail รวมถึงบริบทเมื่อกดย้อนกลับตาม [แผนเดิม](mobile-experience.md#8-แผนส่งมอบ-8-pr)
