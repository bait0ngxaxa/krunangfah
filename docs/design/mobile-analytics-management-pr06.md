# การวิเคราะห์และจัดการระบบบนมือถือ PR 06/08

Baseline ที่ตรวจจาก `origin/main` คือ `4b6cfff479ce30cff8eaedadcefaea2a1fecbb60` รวม PR #40 สำหรับ Issue #39 แล้ว ใช้ `309455f2402809d5662207254d271ff01ee5cfb5` สำหรับภาพหลังปรับรอบแรก และ `d778d3c1d38712c9699d3a9a6053d7f839b78760` สำหรับภาพ dialog นำเข้าหลังเพิ่มจำนวนรายการในหัว dialog

## เส้นทางและสิทธิ์จากซอร์ส

| เส้นทาง | ผู้ดูแลระบบ | ผู้ดูแลโรงเรียนหลัก | ผู้ดูแลโรงเรียนรอง | ครูประจำชั้น |
| --- | --- | --- | --- | --- |
| `/analytics` | ภาพรวมระบบ เลือกโรงเรียนเพื่อดูรายละเอียดและส่งออกรายชื่อ | ข้อมูลโรงเรียนและส่งออกรายชื่อตามตัวกรอง | ข้อมูลโรงเรียน | ข้อมูลห้องที่รับผิดชอบ |
| `/students/import` | เปิดหน้าได้ บัญชีระบบใน fixture ไม่มีโรงเรียน จึงนำเข้าไม่ได้ | นำเข้าในโรงเรียน | นำเข้าในโรงเรียน | นำเข้าในห้องที่รับผิดชอบ |
| `/teachers/add` | ไป Dashboard | จัดการห้อง รายชื่อครู และคำเชิญ | ดูรายชื่อที่เกี่ยวข้องและสร้างคำเชิญ | ไป Dashboard |
| `/teachers/skill` | ทรัพยากรครู | ทรัพยากรครู | ทรัพยากรครู | ทรัพยากรครู |
| `/school/classes` | ไป Dashboard | จัดการครู ผู้ดูแล และห้องที่ปรึกษา | อ่านอย่างเดียว | อ่านอย่างเดียว |
| `/admin/system` | ค้นหา เปิดรายละเอียด ตรวจผลกระทบ และจัดการตามสิทธิ์ของรายการ | ไป Dashboard | ไป Dashboard | ไป Dashboard |
| `/admin/invites` | สร้าง คัดลอก และยกเลิกคำเชิญตามสถานะ | ไป Dashboard | ไป Dashboard | ไป Dashboard |
| `/admin/users` | ไป System Center พร้อม `tab=users`, `q` และ `entityType=staff` | ไป Dashboard | ไป Dashboard | ไป Dashboard |
| `/admin/data-management` | ไป System Center พร้อม `tab=data`, `q`, `entityType` และ `dataState` ที่ส่งมา | ไป Dashboard | ไป Dashboard | ไป Dashboard |

Protected Layout ตรวจ session และสถานะ onboarding ก่อนเข้าหน้า การตรวจสิทธิ์ระดับ route และ mutation ยังอยู่ที่ server ตามเดิม เส้นทางห้องเรียนใช้ `canViewSchoolClasses` และกรองข้อมูลผู้ดูแลหรือครูที่ลงทะเบียนตาม `isPrimary` ส่วนหน้าเชิญครูใช้ `getTeacherManagementCapabilities` สำหรับการแสดงฟอร์มและปุ่ม

## การปรับตามสิ่งที่พบ

- **Analytics** ตัวกรองแถวเดียวที่ 320 px เพิ่มพื้นที่อ่านชื่อโรงเรียน ห้อง และรอบ ตัวเลือกใช้ touch target ขั้นต่ำ 44 CSS px ใต้ breakpoint เดสก์ท็อป ส่วนที่ใช้เปรียบเทียบข้อมูลยังเป็นตารางและเลื่อนแนวนอนภายในกรอบที่โฟกัสได้ด้วยคีย์บอร์ด แถวระดับความเสี่ยงของ PHQ-A ใช้ row header กราฟใช้มิติและชุดข้อมูลเดิมพร้อมคืนพื้นที่ให้แกนและให้ legend ขึ้นหลายบรรทัดบนจอแคบ
- **นำเข้า** ตารางพรีวิวใช้กรอบเลื่อนเดียวและคงการแบ่งหน้ากับ identity ของแถวเดิม การยืนยันและลบแถวขึ้นใน portal เพื่อให้การซ้อนชั้นอยู่เหนือแบนเนอร์ ย้ายการเลื่อนผลนำเข้าบนมือถือไปที่ตัว dialog ปุ่มหลักยังอยู่ใน footer และผลลัพธ์เต็มรูปแบบแสดงรายการสำเร็จหรือไม่ผ่านตามที่ server ส่งมา
- **ครูและโรงเรียน** แถบทางลัดแสดงชื่อขั้นตอนเต็มและขึ้นหลายบรรทัดได้ ใช้ตัวเลือก wrap ของ Tabs ที่มีอยู่แล้ว รายชื่อยาวใช้การเลื่อนหน้าในมือถือและคงกรอบเลื่อนเดสก์ท็อป วิดีโอใช้สัดส่วน 16:9
- **ศูนย์ดูแลระบบ** ผลค้นหาและประวัติใช้การเลื่อนหน้าใต้ breakpoint ของ layout สองคอลัมน์ เมื่อเลือกรายการ โฟกัสไปที่รายละเอียดพร้อมปุ่มกลับไปยังผลที่เลือก Dialog สำหรับผลกระทบและการดำเนินการบัญชีใช้ `CareDialog` จึงอยู่เหนือ shell และรองรับ Escape ตามสถานะ pending เส้นทาง reason, preview, การตรวจ stale write, audit และ transaction ใช้ handler เดิม
- **คำเชิญ** รายชื่อใช้การเลื่อนหน้าในมือถือ ช่องข้อความยาวย่อได้ในฟอร์ม การยืนยันยกเลิกใช้ dialog ร่วมแบบเดียวกับงานที่ต้องจำกัดโฟกัส

คงภาพประกอบ พื้นหลัง และสีเดิม รวมถึง Google Sans Thai และคู่สี `#0bd0d9` / `#0f172a` การ์ดและแบนเนอร์ที่จัดพื้นที่ได้อยู่แล้วคงไว้ ตัวกรอง Analytics ใช้ URL ที่ประกอบโดยตัวช่วยเดิม ปุ่มส่งออกรายชื่อยังใช้ scope ที่รับจากตัวกรองและถูกปิดขณะเปลี่ยนบริบท

## รายละเอียดคำเตือนและข้อผิดพลาดของการนำเข้า

- Parser ส่งข้อความพร้อมเลขแถว Excel ให้ uploader และ preview ครบตามที่ตรวจพบ Dialog แสดงทุกรายการตามลำดับ และแสดงจำนวนในหัว dialog กรณีข้อความเดี่ยวและ custom children ใช้แนวทางเดิม
- คะแนนข้อ 1–9 เป็นศูนย์และรหัสมาจากเซลล์ตัวเลขใช้รายละเอียดจากแถวที่อยู่ในพรีวิวสำหรับการส่งจริง แสดงรหัส ชื่อ และห้อง ใช้ identity ของแถวแยกรายการที่ชื่อหรือรหัสซ้ำ การลบจะตัดแถวออกจากรายการที่คำนวณใหม่ คงการยืนยันจำนวนรหัสตัวเลขและการตรวจซ้ำเมื่อส่ง payload
- รายการนักเรียนที่ถูกกรองออกมีข้อมูลครบอยู่แล้ว คำเตือนกิจกรรมรอบก่อนเป็นข้อมูลรวมระดับบริบทห้องเรียนตาม `IncompleteActivityInfo` คงจำนวนและลักษณะคำเตือนเดิม
- Server มี validation ที่หยุดเมื่อพบแถวแรกในบางเงื่อนไข เช่น รูปแบบคะแนนภายในและข้อมูลบังคับไม่ครบ ฝั่ง UI แสดงรายละเอียดที่ได้รับจากเงื่อนไขเหล่านี้ครบ การตรวจหลายแถวเพิ่มจาก server อยู่นอกขอบเขต งานนี้คงการปิดบังเลขบัตรและการจำกัดข้อความตัวอย่างค่าดิบจากเซลล์

## การตรวจด้วยคำสั่ง

| คำสั่ง | ผล |
| --- | --- |
| `git diff origin/main...HEAD --check` | ผ่าน |
| `npm run lint` | ผ่าน มี warning เดิม 3 รายการเรื่อง internal navigation ใน LogoutButton, SchoolSetupWizard และ SecuritySettingsForm |
| `npm run typecheck` | ผ่าน |
| `npm run test:ci -- import-modals import-preview-context import-preview-utils import-actions-incomplete-warning import-numeric-student-id` | 41 เคส ผ่าน |
| `npm run test:ci -- analytics` | 192 เคส ผ่าน |
| `npm run test:ci -- import- named-submission` | 209 เคส ผ่าน |
| `npm run test:ci -- action-dialog system- invite- school- teacher- mobile-shell` | 329 เคส ผ่าน |
| `npm run test:ci -- import-preview-context import-numeric-student-id import-actions-incomplete-warning teacher-management` | 36 เคส ผ่านหลังแก้การซ้อนชั้นของ dialog |
| `npm run test:integration -- analytics named-submission-export-route import-students-concurrency import-numeric-student-id import-master-data-guard school-class teacher-invite user-management school-admin-invite-flow counseling-recovery system-admin-phq-consistency` | PostgreSQL 16 แยก 19 ไฟล์ 136 เคส ผ่านโดยใช้ role จำกัดสิทธิ์และตรวจ marker ตามเครื่องมือของ repo |
| `npm run test:ci -- import-modals import-preview-context import-numeric-student-id` | 32 เคส ผ่านหลังตรึงจำนวนคำเตือนในหัว dialog |
| `npm run build -- --webpack` | ผ่านทั้ง baseline และ revision ของโค้ดหลังปรับ รวมรอบที่ตรึงจำนวนคำเตือนในหัว dialog |

ชุด integration สำหรับการส่งออกอ่านไฟล์จริงด้วย ExcelJS และตรวจชื่อ sheet, คอลัมน์ข้อมูล, ค่ารายแถว, การจำกัดโรงเรียนของผู้ดูแลหลัก และความแตกต่างของรอบ 1/2 ส่วนผลทดสอบ Analytics ครอบคลุม URL, filter dependency, ปี/เทอมย้อนหลัง, coverage และ active population ชุดนำเข้าตรวจการสร้างซ้ำ, การจับคู่รหัสตัวเลข, guard ข้อมูลหลัก และการแจ้งรายการท้ายสุดที่ 12, 18, 100 และ 1,000 ข้อ

## ขอบเขตของระบบเดิมที่พบ

- System Center อ่าน `q` และ `entityType` เพื่อเรียกผลค้นหา และเก็บ query parameters อื่นไว้เมื่อเขียน URL เดิม การเลือกรายการยังอยู่ใน client state ตามขอบเขต ADR 0014 หน้าปัจจุบันไม่มี pagination, ตัวกรองโรงเรียนแยก หรือการ restore รายการที่เลือกผ่าน URL ค่า `dataState` จาก legacy ยังอยู่ใน URL แต่หน้าศูนย์ดูแลระบบปัจจุบันไม่ได้ส่งค่านี้เป็นตัวกรองค้นหา
- ตรวจพบจากซอร์สว่า search fields ตั้งค่าเริ่มต้นจาก URL ตอน mount และการ submit ใช้ `router.replace` URL ที่เปลี่ยนจาก history ใน component instance เดิมอาจไม่อัปเดตค่าของ draft fields ประเด็นนี้เป็นความเสี่ยงจากซอร์สที่อยู่นอกการปรับ responsive
- การจัดการข้อมูลใช้ผลของ server action และ stale confirmation เดิม หากขาดการตอบกลับหลัง commit ผู้ใช้ยังอาจต้องตรวจสถานะด้วยการค้นหาอีกครั้ง เคสนี้เป็นความเสี่ยงข้างเคียง การกู้คืนของงานคำปรึกษาใน PR #40 ใช้ระบบเดิมและทดสอบแยก
- ใน repo มี endpoint export แบบ Excel ที่ผู้ใช้เรียกจาก Analytics คือ named submission ส่วนสรุปแบบไม่ระบุชื่อแสดงเป็นข้อมูลรวมใน Analytics

## การตรวจ production ในเบราว์เซอร์

ใช้ Chrome 158.0.8127.38 บน Windows ผ่าน CDP ที่ DPR 1 และเปิด reduced motion ทั้งสอง revision ใช้ Next.js production build, PostgreSQL 16 และ Redis 7 ชุดสังเคราะห์แยกจากระบบจริง ภาพของ dialog และตารางจับที่สถานะเดียวกัน โดยเปิด dialog หรือเลื่อนไปยังหัวข้อเดียวกัน ตำแหน่งใน viewport อาจต่างกันตาม layout และการย้ายโฟกัส [SHA-256 ของภาพ](mobile-analytics-management-pr06/manifest.json)

| จุดตรวจ | ก่อน | หลัง |
| --- | --- | --- |
| ตัวกรอง Analytics และปุ่มส่งออก · 320 × 568 | [ภาพ](mobile-analytics-management-pr06/before/analytics-filters-320x568.png) | [ภาพ](mobile-analytics-management-pr06/after-final/analytics-filters-320x568.png) |
| ตัวกรอง Analytics · 1440 × 900 | [ภาพ](mobile-analytics-management-pr06/before/analytics-filters-1440x900.png) | [ภาพ](mobile-analytics-management-pr06/after-final/analytics-filters-1440x900.png) |
| กราฟแนวโน้ม · 320 × 568 | [ภาพ](mobile-analytics-management-pr06/before/analytics-chart-320x568.png) | [ภาพ](mobile-analytics-management-pr06/after-final/analytics-chart-320x568.png) |
| ตาราง Analytics · 390 × 844 | [ภาพ](mobile-analytics-management-pr06/before/analytics-table-390x844.png) | [ภาพ](mobile-analytics-management-pr06/after-final/analytics-table-390x844.png) |
| พรีวิวนำเข้า · 320 × 568 | [ภาพ](mobile-analytics-management-pr06/before/import-preview-320x568.png) | [ภาพ](mobile-analytics-management-pr06/after-final/import-preview-320x568.png) |
| ข้อผิดพลาด 1,000 แถว · 320 × 568 | [ภาพ](mobile-analytics-management-pr06/before/import-long-errors-320x568.png) | [ภาพ](mobile-analytics-management-pr06/after-final/import-long-errors-320x568.png) |
| ยืนยันนำเข้าและคำเตือนคะแนนศูนย์ · 320 × 568 | [ภาพ](mobile-analytics-management-pr06/before/import-zero-score-320x568.png) | [ภาพ](mobile-analytics-management-pr06/after-final/import-zero-score-320x568.png) |
| ผลนำเข้าสำเร็จ · 390 × 844 | [ภาพ](mobile-analytics-management-pr06/before/import-result-390x844.png) | [ภาพ](mobile-analytics-management-pr06/after-final/import-result-390x844.png) |
| จัดการครู · 320 × 568 | [ภาพ](mobile-analytics-management-pr06/before/teacher-management-320x568.png) | [ภาพ](mobile-analytics-management-pr06/after-final/teacher-management-320x568.png) |
| ทรัพยากรครู · 390 × 844 | [ภาพ](mobile-analytics-management-pr06/before/teacher-skill-390x844.png) | [ภาพ](mobile-analytics-management-pr06/after-final/teacher-skill-390x844.png) |
| จัดการครูในโรงเรียน · 390 × 844 | [ภาพ](mobile-analytics-management-pr06/before/school-management-390x844.png) | [ภาพ](mobile-analytics-management-pr06/after-final/school-management-390x844.png) |
| ผลค้นหาศูนย์ดูแลระบบ · 390 × 844 | [ภาพ](mobile-analytics-management-pr06/before/system-results-390x844.png) | [ภาพ](mobile-analytics-management-pr06/after-final/system-results-390x844.png) |
| รายละเอียดโรงเรียน · 390 × 844 | [ภาพ](mobile-analytics-management-pr06/before/system-detail-390x844.png) | [ภาพ](mobile-analytics-management-pr06/after-final/system-detail-390x844.png) |
| ศูนย์ดูแลระบบสองคอลัมน์ · 1440 × 900 | [ภาพ](mobile-analytics-management-pr06/before/system-detail-1440x900.png) | [ภาพ](mobile-analytics-management-pr06/after-final/system-detail-1440x900.png) |
| ยืนยันปิดใช้งานโรงเรียน · 390 × 844 | [ภาพ](mobile-analytics-management-pr06/before/system-confirm-390x844.png) | [ภาพ](mobile-analytics-management-pr06/after-final/system-confirm-390x844.png) |
| จัดการคำเชิญ · 390 × 844 | [ภาพ](mobile-analytics-management-pr06/before/system-invites-390x844.png) | [ภาพ](mobile-analytics-management-pr06/after-final/system-invites-390x844.png) |

| การตรวจ workflow | หลักฐาน |
| --- | --- |
| คำเตือนและข้อผิดพลาดจำนวนมาก | นำเข้า workbook สังเคราะห์ 1,000 แถวที่อายุไม่ผ่าน ตรวจครบ 1,000 รายการและกด End ถึงแถว Excel 1001 อีก workbook มีคะแนนศูนย์ 105 แถวและรหัสตัวเลข 1 แถวในกลุ่มเดียวกัน กด End ถึงรหัส PR06-0105 ปุ่มยืนยันและปิดอยู่ใน viewport ที่ 320 × 568 และ 568 × 320 [ข้อผิดพลาดแถวสุดท้าย](mobile-analytics-management-pr06/after-final/import-long-errors-end-320x568.png) · [คะแนนศูนย์แถวสุดท้าย](mobile-analytics-management-pr06/after-final/import-zero-score-end-320x568.png) · [แนวนอน](mobile-analytics-management-pr06/after-final/import-zero-score-end-568x320.png) |
| พรีวิวและผลนำเข้า | Chromium นำเข้า MOB-004 ในห้อง ม.1/1 แล้วพบรายการใน dialog และตรวจ PostgreSQL ว่ามีนักเรียนหนึ่งคนกับผล PHQ รอบ 1 หนึ่งรายการ คะแนนรวม 0 ใช้การล้าง cache เฉพาะ Redis ชั่วคราวระหว่างเปรียบเทียบการนำเข้าไฟล์เดิมทั้งสอง revision เพื่อให้ตรวจการเขียนจริงรอบหลังได้ |
| Analytics และสิทธิ์ส่งออก | ทดสอบทั้งสี่บทบาท ยืนยันสิทธิ์ปุ่มตามบริบทและ HTTP 403 จากคำขอโดยตรงของครูและผู้ดูแลรอง ลิงก์ระบุเทอม/ห้องยังเลือก ม.1/1 หลัง refresh และค่าปีผิดรูปถูกนำออกจาก URL ทดลองย้อนกลับจากหน้าทรัพยากรครูและไปข้างหน้าโดยคงบริบทแต่ละหน้า เปิดอ่าน workbook ที่ Chrome สร้างจากปุ่มส่งออกและตรวจตัวกรองปี 2569 เทอม 2 รอบ 1 ห้อง ม.1/1 พร้อมข้อมูลสังเคราะห์ทั้งสามแถว |
| ครูและโรงเรียน | ทั้งสี่บทบาทเข้าหน้าทรัพยากรได้ หน้าจัดการครูเปิดได้เฉพาะผู้ดูแลหลักและรอง แถบขั้นตอนจัดการขึ้นเฉพาะผู้ดูแลหลัก หน้าจัดการครูในระบบแสดงอ่านอย่างเดียวสำหรับผู้ดูแลรองและครู |
| ศูนย์ดูแลระบบ | เปิดลิงก์ตรงด้วย q และ entityType เลือกโรงเรียนแล้วโฟกัสไปที่รายละเอียด กลับไปที่แถวเดิมได้ กด Escape ยกเลิกการปิดโรงเรียนและคืนโฟกัส จากนั้นปิดและกู้คืนโรงเรียนสังเคราะห์โดยคงคำค้น ตรวจ PostgreSQL ว่าทั้งสอง audit records ตรงกับโรงเรียนและเหตุผลที่ส่ง และโรงเรียนกลับสู่สถานะใช้งาน ทดสอบ preview ลบถาวรที่หมดอายุโดยเปลี่ยนข้อมูลหลังเปิด confirmation และยืนยันว่า UI แจ้งให้ตรวจข้อมูลล่าสุด คง URL และ PostgreSQL ยังมีโรงเรียนโดยไม่มี event ลบถาวร |
| คำเชิญและ legacy redirects | สร้างคำเชิญสังเคราะห์ ยกเลิก dialog ด้วย Escape และคืนโฟกัส จากนั้นเพิกถอนและตรวจว่าไม่เหลือรายการใน PostgreSQL ทดสอบ redirect ของบัญชีอื่นและตรวจ URLs จาก legacy ทั้งสองเส้นทาง รวม q, tab, entityType และ dataState |
| Responsive | ตรวจ layout ที่ 320, 375, 390, 430, 568 × 320, 768, 1023, 1024, 1025 และ 1440 px ตามงาน ตัวเลือกห้อง Analytics สูง 44 px ที่ 320–1023 px และ 40 px ที่ 1024–1440 px ตาม layout เดสก์ท็อป กรอบเอกสารไม่กว้างกว่า viewport ในการวัดตัวกรอง แถบเลื่อนเดสก์ท็อปกินพื้นที่ 15 px |
| Desktop regression | เปรียบเทียบ Analytics, พรีวิว, หน้าครูและโรงเรียน, System Center และคำเชิญที่ 1440 × 900 Layout สองคอลัมน์ยังอยู่ การเปลี่ยนที่เห็นได้บนเดสก์ท็อปอยู่ที่ semantics และการจัดการ overflow/โฟกัสของตารางหรือ dialog |

ข้อจำกัดของภาพและการทดสอบ เบราว์เซอร์เดสก์ท็อปจำลอง viewport และส่ง touch events ใน Chrome เพื่อเลื่อนคำเตือนบนมือถือ หลักฐานการเลื่อนไปท้ายรายการใช้คีย์บอร์ด ยังไม่ได้ทดสอบ gesture จริงบน iOS Safari/Android Chrome, screen reader หรือคีย์บอร์ดเสมือน การทดสอบ Chrome ใช้เส้นทางและสถานะตามตาราง ตัวอย่างที่ยังไม่ได้ทดสอบใน Chrome ได้แก่ query failure ของทุกบทบาท การยอมรับคำเชิญ และการขาดการตอบกลับระหว่างบันทึก

## ผลแก้ตามรีวิว PR #41

ทำซ้ำข้อ F01 กับ fixture ที่มีหนึ่งแถวนำเข้าได้ ข้อผิดพลาดจากไฟล์ และนักเรียนทั้งในห้องที่ไม่มีในระบบและนอกห้องที่ครูดูแล เมื่อหน่วงผลโหลดห้องจนข้อผิดพลาดจากไฟล์เปิดอยู่ การทดสอบคอมโพเนนต์พบสอง dialog พร้อมกัน การกด Escape ครั้งเดียวใน fixture แบบควบคุมปิดทั้งคู่และทิ้งโฟกัสไว้ที่ `body` Chrome ที่ 390 × 844 บนซอร์สแอปจาก HEAD ที่รีวิวพบสอง dialog เช่นกัน โดยคำเตือนห้องเรียนรับโฟกัสไปก่อนผู้ใช้อ่านข้อผิดพลาดจบ ในรอบ Chrome นี้ Escape เหลือหนึ่ง dialog

พรีวิวแสดงข้อผิดพลาดจากไฟล์ก่อน แล้วจึงแสดงคำเตือนห้องเรียนที่รอตรวจ แต่ละ dialog จัดการโฟกัส Escape และ body scroll เฉพาะขณะเปิด การเปลี่ยน callback ระหว่าง render ใช้ handler ล่าสุดและรักษา lifecycle เดิม หลังปิดรายการสุดท้ายจะคืนโฟกัสให้ตัวเปิดที่ยังใช้งานได้ หรือปุ่ม “ยกเลิก” ในพรีวิวเมื่อไฟล์เปิด dialog โดยไม่มีตัวเปิดอยู่แล้ว กติกาการกรองและการยืนยันนำเข้าใช้เงื่อนไขเดิม

Regression tests ใน `import-preview-context.test.tsx` ครอบคลุมห้องที่ไม่มี ห้องนอกขอบเขต การโหลดบริบทช้า การวน Tab และ Shift+Tab, Escape ทีละ dialog, การคืน overflow และโฟกัส และการถอดพรีวิวระหว่างเปิด dialog ตรวจว่าแถวนำเข้าได้และสิทธิ์เปิดการยืนยันยังอยู่ โดย callback ยกเลิกและการส่งข้อมูลไม่ถูกเรียกจากการปิดคำเตือน

ตรวจ Chrome 158.0.8127.38 บน production build ของ `68a3fb788c444d8649e626942b75e375d415ed97` ใช้ PostgreSQL และ Redis แยกกับ workbook สังเคราะห์ หน่วง server action ของการโหลดบริบทผ่าน CDP จน dialog แรกได้โฟกัส แล้วปล่อยให้ผลห้องเรียนมาถึง

| Viewport | ผลตรวจ |
| --- | --- |
| 320 × 568 | Tab และ Shift+Tab วนใน dialog ที่เปิด ใช้ touch จำลองและ End ถึงรายการสุดท้ายของทั้งสอง dialog ปุ่มรับทราบยังมองเห็น [ภาพท้ายคำเตือน](mobile-analytics-management-pr06/review-lifecycle/mixed-last-320x568.png) |
| 390 × 844 | ลำดับและการคืนโฟกัสผ่าน ใช้ touch จำลองทั้งสอง dialog และตรวจ dialog ผลนำเข้าแยก |
| 568 × 320 | ลำดับและการคืนโฟกัสผ่าน ใช้ touch จำลองทั้งสอง dialog และถึงรายการสุดท้ายในแนวนอน [ภาพท้ายคำเตือน](mobile-analytics-management-pr06/review-lifecycle/mixed-last-568x320.png) |
| 1440 × 900 | ตรวจลำดับ โฟกัส และรายการสุดท้ายของทั้งสอง dialog ด้วยคีย์บอร์ด |

ทั้งสี่ขนาดเห็นข้อผิดพลาด 36 รายการจนถึงแถว Excel 38 จากนั้น Escape เปิดคำเตือน 37 คน โดยมีทั้งห้องที่ไม่มีในระบบและห้องนอกขอบเขต Escape ครั้งถัดไปคืนค่า overflow เดิมและโฟกัสปุ่มยกเลิก โดยพรีวิวยังมีหนึ่งแถวที่นำเข้าได้ ตรวจการยกเลิก dialog ลบแถวและ dialog ยืนยันว่าโฟกัสกลับไปที่ปุ่มเปิดเดิม ตรวจซ้ำว่า uploader แสดงข้อผิดพลาดครบ 1,000 รายการถึงแถว Excel 1001 และ dialog ยืนยันแสดงนักเรียนคะแนนศูนย์ครบ 105 คนถึงรหัส PR06-0105 พร้อมปุ่มที่เข้าถึงได้ทั้งแนวตั้งและแนวนอน

คำสั่ง `git diff --check`, `npm run lint`, `npm run typecheck`, `npm run test:ci -- import-` และ `npm run build -- --webpack` ผ่าน กลุ่มทดสอบนำเข้า 16 ไฟล์รวม 185 เคส มี lint warning เดิมสามรายการ ทดสอบ touch ผ่าน Chrome CDP บนเดสก์ท็อป ยังไม่มีผลจากอุปกรณ์ iOS Safari หรือ Android Chrome จริง
