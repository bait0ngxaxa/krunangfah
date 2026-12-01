
# การเข้าสู่ระบบ การเริ่มใช้งาน และบัญชีบนมือถือ PR 07/08

Baseline คือ [b8f97d0](https://github.com/bait0ngxaxa/krunangfah/commit/b8f97d05894d5add013a464b31566068d98fb032) ซึ่งตรงกับ origin/main หลัง fetch โค้ดที่ใช้ตรวจหลังแก้คือ [9657ee1](https://github.com/bait0ngxaxa/krunangfah/commit/9657ee163b648eb5cf048c40302ee9233ab59c0d) เอกสารและหลักฐานอยู่ใน commit ถัดมา

## เส้นทางและสิทธิ์จากซอร์ส

| เส้นทาง | ยังไม่เข้าสู่ระบบ | ผู้ดูแลระบบ | ครูนางฟ้าแอดมินหลัก | ครูนางฟ้าแอดมินรอง / ครูประจำชั้น |
| --- | --- | --- | --- | --- |
| / | หน้าแนะนำและลิงก์เข้าสู่ระบบ | ไป /dashboard | ไป /dashboard แล้วใช้ guard ของ protected layout | เหมือนแอดมินหลักในขั้น redirect |
| /signin, /forgot-password, /reset-password | ฟอร์มตามเส้นทางและสถานะโทเค็น | ทั้งสามหน้าไป /dashboard | ทั้งสามหน้าไป /dashboard ผ่าน guard ตามสถานะ | ทั้งสามหน้าไป /dashboard ผ่าน guard ตามสถานะ |
| /invite/[token] | อ่านคำเชิญและส่งรหัสผ่านได้ตามคำเชิญ | เส้นทางเดิมเปิดตามโทเค็น | เหมือนผู้ดูแลระบบ | เหมือนผู้ดูแลระบบ |
| /invite/admin/[token] | ลงทะเบียนและพยายามเข้าสู่ระบบอัตโนมัติตามผล action | เส้นทางเดิมเปิดตามโทเค็น | เหมือนผู้ดูแลระบบ | เหมือนผู้ดูแลระบบ |
| /teacher-profile | ไป /signin | ข้ามไป /dashboard | กรอกเมื่อยังไม่มีโปรไฟล์ เมื่อมีโปรไฟล์แล้วไป /school-setup ถ้ายังไม่มีโรงเรียน หรือไป /dashboard ถ้ามี | ใช้ guard โปรไฟล์เดียวกัน |
| /school-setup | ไป /signin | ข้ามไป /dashboard | ต้องมีโปรไฟล์ เริ่มข้อมูลโรงเรียนหากยังไม่ผูกโรงเรียน หรืออ่านขั้นจากสถานะที่บันทึกแล้ว ผู้ที่เสร็จแล้วและมีโรงเรียนไป /dashboard | ผู้มีโรงเรียนไป /dashboard กรณีข้อมูลไม่มีโรงเรียนยังผ่านการตัดสินใจของหน้า และ server action ใช้ requirePrimaryAdmin |
| /settings | ไป /signin | รหัสผ่านและ session ข้อมูลครูขึ้นกับผล query โปรไฟล์ | เพิ่มส่วนแก้ข้อมูลโรงเรียนเมื่อ query มีข้อมูล และส่วนข้อมูลครูเมื่อมีโปรไฟล์ | ข้อมูลครูตามโปรไฟล์ รหัสผ่าน และ session |

NavbarGreenBar เป็นของแต่ละหน้า public, auth และ invite กลุ่ม auth และ invite ส่ง rotateSession=false ให้ Providers กลุ่ม onboarding มีทางออกจากระบบของตัวเอง ส่วน /settings ใช้ protected layout และ bottom navigation ของ PR02 หน้า onboarding ตรวจ session จากฐานผ่าน requireAuth แยกจาก proxy ที่ตรวจเฉพาะ cookie เพื่อทำ redirect เบื้องต้น

## สถานะและพฤติกรรมจากซอร์ส

| Workflow | สถานะที่เส้นทางใช้ | การเปลี่ยนหน้าและแหล่งข้อมูล |
| --- | --- | --- |
| Sign-in | เริ่มกรอก, validation, pending, รหัสผ่านผิด, rate limit, network, สำเร็จ | POST /api/auth/signin แล้วใช้ getSafeCallbackUrl ก่อน router.push และ router.refresh ผู้มี session แล้วไป dashboard |
| Forgot-password | เริ่มกรอก, validation, pending, สำเร็จแบบเดียวกันทั้งอีเมลที่มีและไม่มีบัญชี, rate limit, request failure | ขออีเมลผ่าน server action ความล้มเหลวด้าน delivery อยู่ฝั่ง server ใช้ลิงก์กลับ /signin |
| Reset-password | ไม่มี token แสดงทางขอใหม่ทันที ถ้ามี token ให้ส่งฟอร์มแล้ว action ตรวจ token ที่ไม่ถูกต้อง หมดอายุ หรือใช้แล้ว | ตรวจ password และ confirmation ตาม schema สำเร็จแล้ว consume token และ invalidate session ผ่าน server จากนั้น UI ไป /signin |
| คำเชิญครู | ไม่พบหรือเพิกถอน, หมดอายุ, ใช้แล้ว, ใช้ได้, ล้มเหลวตอน accept | token hash อ้างถึงโรงเรียน บทบาทและตัวตนตามคำเชิญ server ตรวจข้อมูลที่เกี่ยวข้องและบันทึกใน transaction สำเร็จแล้วไป /signin?registered=true |
| คำเชิญแอดมิน | ไม่พบหรือเพิกถอน, หมดอายุ, ใช้แล้ว, ใช้ได้ทั้งสองบทบาท, ล้มเหลวตอน accept หรือเข้าสู่ระบบหลังสร้างบัญชี | server กำหนด role และ isPrimary ตาม token ใน transaction ครูนางฟ้าแอดมินไป /teacher-profile ผู้ดูแลระบบไป /dashboard ถ้าสร้างบัญชีแล้วแต่เข้าสู่ระบบไม่สำเร็จใช้ /signin |
| โปรไฟล์ครู | ขาดโปรไฟล์, validation, server error, pending, มีโปรไฟล์แล้ว | React Hook Form จัดการข้อความและ focus ฟิลด์ผิดตามลำดับ server action ตรวจ profile และสิทธิ์ เส้นทางถัดไปผ่าน /school-setup |
| ตั้งค่าโรงเรียน | ข้อมูลโรงเรียน → ห้องเรียน → รายชื่อครู → สรุป → dashboard | ไม่มีโรงเรียนเริ่มขั้นแรก จากนั้นฐานข้อมูลเก็บ SCHOOL_CREATED, CLASSES_PENDING, ROSTER_PENDING และ COMPLETED การย้อนจากสรุปหรือรายชื่อใช้ action เดิม ข้ามรายการห้องและครูได้ตามข้อความช่วยเหลือเดิม |
| ข้อมูลบัญชี | โปรไฟล์มี/ไม่มี, validation, pending, บันทึกหรือเกิดข้อผิดพลาด | getMySchoolInfo และ updateMySchoolInfo ตรวจ requirePrimaryAdmin ฝั่ง server ส่วนข้อมูลครูใช้บัญชีปัจจุบัน |
| รหัสผ่านบัญชี | รหัสปัจจุบันผิด, validation, pending, network, บันทึกสำเร็จ | action เดิมตรวจรหัสผ่านและเพิกถอน session ตามนโยบายเดิม สำเร็จแล้วไป /signin |
| Session และ logout | session ปัจจุบัน, session อื่นที่ยัง active, session หมดอายุ/เพิกถอน, query/mutation error | รายการคัดตาม userId, revokedAt และ expiresAt การเพิกถอนผูก userId และกัน session ปัจจุบัน metadata เท่าที่ action เดิมคืน logout ใช้ POST /api/auth/signout และนำทางไป / |

Token ที่หายใช้กับหน้า reset ส่วน invite ที่ขาด path segment จะไม่เข้า dynamic route คำเชิญที่ถูกเพิกถอนถูกลบตาม workflow เดิมจึงแสดงผลเหมือน token ที่ไม่พบ Reset token ไม่มีสถานะ revoke แยก และ onboarding กับ settings ไม่ต้องมี token ใน URL

## ผลตรวจ layout และการปรับ

- หน้าแรกเดิมใช้ h-screen และวางภาพหลักกับคำบรรยายแบบ absolute จอสั้นจึงไม่มีพื้นที่ให้เลื่อนเห็นองค์ประกอบตามลำดับ บนมือถือภาพและคำบรรยายอยู่ใน document flow และ CTA สูงอย่างน้อย 44 CSS px ใช้ไฟล์ภาพและการวางแบบเดิมที่ breakpoint เดสก์ท็อป
- Auth และ invite เดิมใช้ min-h-dvh กับ document scroll อยู่แล้ว เก็บ layout และ AuthBackgroundImage เดิม ลดพื้นที่ขอบการ์ดบนจอแคบและพื้นที่แนวตั้งบนแนวนอน เพิ่มขนาดพื้นที่แตะลิงก์ และจัดข้อมูลคำเชิญครูเป็นป้ายตามด้วยค่าที่ตัดบรรทัดได้ ไม่มี dialog เพิ่ม
- Sign-in กันการส่งซ้ำระหว่างคำขอและแสดงความล้มเหลวใน live region ชุดเดียว Forgot-password ย้าย focus ไปหัวข้อเมื่อผลตอบกลับมาแทนฟอร์ม Reset มีคำอธิบายข้อกำหนดที่ผูกกับช่องรหัสผ่านและปุ่มเปิดหรือซ่อนแยกแต่ละช่อง บนเดสก์ท็อปไอคอนปรากฏขณะชี้หรือโฟกัสช่องและขณะที่แสดงรหัสผ่าน
- แถบ onboarding เลื่อนพร้อมเอกสารบนมือถือเพื่อให้มีพื้นที่สำหรับฟอร์มเมื่อจอสั้น แถบขั้นตอน wizard แสดงทุกขั้นพร้อม aria-current=step และไม่ได้เพิ่มปุ่มข้ามขั้น ปุ่มนำทางถูกปิดระหว่างบันทึก และเมื่อเครือข่ายล้มเหลว UI คงขั้นปัจจุบันพร้อมข้อความโดยไม่ส่งซ้ำอัตโนมัติ
- Settings ลด padding ของการ์ดบนจอแคบและใช้ระยะเดียวกันใน loading state ปุ่ม session เรียงแนวตั้งบนมือถือและมีสถานะกำลังอัปเดต ข้อผิดพลาดของ request ไม่ล้างรายการที่โหลดไว้ ช่องรหัสผ่านอ้างถึง validation message โดยคง autocomplete เดิม
- TeacherGeneralInfoForm, SchoolGeneralInfoForm, LogoutButton, ClassListEditor, TeacherRosterEditor, SetupSummary และ AuthBackgroundImage ใช้โครงสร้างควบคุมเดิม มีพื้นที่เพิ่มจากการ์ดที่ครอบอยู่ Server actions, schema, rate limits, redirect policy, session lifecycle, token lifecycle และ protected shell ไม่มีการแก้ไฟล์ใน PR นี้

ดู [CSS Values ระดับ 4](https://www.w3.org/TR/css-values-4/#viewport-relative-lengths), [Tailwind responsive และ state variants](https://tailwindcss.com/docs/hover-focus-and-other-states) และ [WAI-ARIA aria-current](https://www.w3.org/TR/wai-aria-1.2/#aria-current)

## คำสั่งตรวจในเครื่อง

| คำสั่ง | ผล |
| --- | --- |
| git diff --check | ผ่าน |
| npm run lint | ผ่าน มีคำเตือนเดิม 3 จุดเรื่อง window.location.href ใน logout, school setup และ password change |
| npm run typecheck | ผ่าน |
| npm run test:ci -- mobile-auth-forms school-setup-wizard auth-pages signin-form proxy.test session.test session-store auth.validation session-management school-admin-invite teacher-invite teacher-profile-page teacher-profile-query-result school-setup-action-surface school-setup-resume | 19 ไฟล์ 185 เคสผ่าน หลังแก้ typing ใน assertion รัน session-management-panel ซ้ำ 2 เคสผ่าน |
| npm run test:integration -- password-reset onboarding-flow teacher-profile school-admin-invite-flow teacher-invite | 5 ไฟล์ 57 เคสผ่านบน PostgreSQL 16 ชั่วคราว ตัวรันตรวจ database marker และ role จำกัดสิทธิ์ตาม repository |
| npm run build -- --webpack | baseline production build ผ่านจาก worktree แยก |
| npm run build | ผ่านด้วย Turbopack ใน workspace พร้อม env ของฐาน, Redis และตัวรับอีเมลสำหรับทดสอบ การลองใน worktree ที่แก้ตำแหน่ง node_modules ไม่ผ่านเพราะ Turbopack จำกัด path ของ loader |

Vitest แสดงคำเตือนเดิมเรื่อง ESM syntax ใน config ที่ Vite จะใช้ native config loader ในอนาคต

## หลักฐาน production browser


ตรวจ Chrome 158.0.8127.38 บน Windows ผ่าน Playwright โดยเปิด reduced motion ใช้ Next.js production server, PostgreSQL 16 และ Redis 7 แบบแยก ใช้บัญชี โรงเรียน และคำเชิญสังเคราะห์ทั้งหมด ตัวรับอีเมล Resend จำลองอยู่บน loopback และเก็บอีเมลในหน่วยความจำสำหรับทดสอบลิงก์ครั้งเดียว ชื่อ fixture อ้างด้วย alias เช่น primary, secondary, profile, wizard, recovery, security และ session

ตรวจ layout 112 คู่เส้นทางกับ viewport ต่อ revision รวมขนาด 320×568, 375×667, 390×844, 430×932, 568×320, 768×1024, 1023×768, 1024×768, 1025×768 และ 1440×900 ตามความเกี่ยวข้อง ผลหลังแก้ไม่มี document-level horizontal overflow ในชุดนี้ และ viewport metadata ไม่มีข้อจำกัด zoom ที่ตรวจด้วยสคริปต์ [ค่าก่อนแก้](mobile-auth-onboarding-account-pr07/before-viewports.json) · [ค่าหลังแก้](mobile-auth-onboarding-account-pr07/after-viewports.json)

| Workflow | หลักฐานที่ตรวจจริง |
| --- | --- |
| Landing และ sign-in | CTA เปิด /signin ช่องแรกได้ focus เมื่อ validation ล้มเหลว จำลอง network failure แล้วลองใหม่ ทดสอบรหัสผ่านผิดและ HTTP 429 จาก Redis callback ภายในไป /settings พร้อม hash ค่า external, protocol-relative, encoded และ malformed ในชุดทดสอบไป /dashboard เปิด /signin ซ้ำขณะเข้าสู่ระบบแล้วพบ dashboard |
| Recovery และ reset | อีเมลไม่มีบัญชีได้หัวข้อเดียวกับบัญชีที่มี และ focus อยู่ที่หัวข้อ กรณีอีเมลไม่มีบัญชีไม่ส่งถึงตัวรับ ทดสอบ rate limit และลิงก์กลับสู่ sign-in ตรวจ missing, malformed, invalid, expired และ consumed ตามพฤติกรรมที่ action ตรวจเมื่อ submit รหัสไม่ตรงและสั้นเกินไปมีข้อความแยก หลังรีเซ็ตไม่เหลือ token record รหัสเก่าใช้ไม่ได้ รหัสใหม่เข้าได้ และ session เดิมถูกปฏิเสธเมื่อร้องขอ /settings |
| คำเชิญ | ทั้งสองเส้นทางแสดง error เมื่อไม่พบ หมดอายุ เพิกถอน หรือใช้แล้ว ยอมรับคำเชิญครู แอดมินโรงเรียน และผู้ดูแลระบบผ่าน UI ตรวจ role, isPrimary, schoolId, โปรไฟล์ครู และปลายทางจากฐานและเบราว์เซอร์ เปิด token เดิมหลังสำเร็จแล้วพบ error |
| โปรไฟล์และสิทธิ์บัญชี | เข้า protected และ onboarding โดยไม่มี session แล้วไป /signin ทดสอบ validation และ focus ที่ชื่อ กรอกโปรไฟล์และยืนยัน record ใน PostgreSQL การเข้าใหม่กลับ dashboard ตรวจ /settings ของผู้ดูแลระบบ แอดมินหลัก แอดมินรอง และครูประจำชั้น มีส่วนแก้โรงเรียนเฉพาะแอดมินหลักใน fixture แก้จังหวัดและชื่อครูแล้วอ่านค่าจากฐานและโหลดหน้าซ้ำ |
| School setup | สร้างโรงเรียนและห้องเรียนใน browser ตรวจ schoolId และ SCHOOL_CREATED เดินหน้าไป CLASSES_PENDING ย้อนกลับแล้วตรวจสถานะเดิม ไป ROSTER_PENDING แล้วออกจากระบบและเข้าสู่ระบบใหม่ พบหน้าสรุปตามสถานะเดิม จำลอง network failure ตอนบันทึกความคืบหน้าและตอนจบ ทั้งสองครั้งฐานและหน้าจอคงขั้นเดิม สุดท้าย /dashboard สอดคล้องกับ COMPLETED ใน PostgreSQL เปิด /school-setup ซ้ำแล้วกลับ dashboard ทดสอบเพิ่ม roster และการห้ามครูแก้ setup ผ่าน integration |
| เปลี่ยนรหัสผ่าน | validation ของช่องปัจจุบันและยืนยันรหัสทำงาน รหัสปัจจุบันผิดแสดงข้อความ เปลี่ยนสำเร็จแล้วไป sign-in ตรวจ hash ด้วย bcrypt ในฐานทดสอบ และ browser context อื่นเสียสิทธิ์เข้าหน้า protected รหัสเก่าใช้ไม่ได้ รหัสใหม่ใช้ได้ |
| Session และ logout | ทดสอบ current-only, refresh, request failure, เพิกถอนรายเครื่อง และเพิกถอนเครื่องอื่นทั้งหมดใน browser context อิสระ หลัง action ตอบสำเร็จ PostgreSQL และการขอ /settings ยืนยันว่าเครื่องที่ถูกเพิกถอนเข้าไม่ได้และเครื่องปัจจุบันยังเข้าได้ Logout API ตอบ 200, cookie ถูกล้าง, browser Back ไม่แสดง protected route และขอ /settings ใหม่กลับ /signin |
| Keyboard และ viewport | บน Chrome ลด viewport จาก 390×844 เป็น 390×320 แล้วเปลี่ยนเป็น 568×320 ตรวจ focus ช่องแรกและช่องท้ายของ sign-in, reset และคำเชิญครู รวมการเลื่อนไปถึง submit โดยไม่มี autofocus ตอนโหลด Unit test ตรวจ focus หลังส่ง forgot-password ปุ่มเปิดและปิดรหัสผ่าน และสถานะ pending เมื่อ wizard กับ session รอคำตอบ |

ชุดทดสอบแบบรวมรอบแรกยืนยัน 6 กลุ่ม และพบผลรอโหลดของ role matrix กับเวิร์กโฟลว์ session ที่ต้องตรวจซ้ำแบบเจาะจง ผล role matrix รอบเจาะจงผ่านทั้งสี่บทบาท รอบ session เจาะจงผ่านหลังรอผล mutation และแถวอุปกรณ์หายไป ก่อนขอหน้า protected ใหม่ รอบเพิ่มเติมผ่านกรณีตัวรับอีเมลปฏิเสธ delivery โดยยังให้ผลแบบไม่เปิดเผยบัญชี, reset request ขาดการเชื่อมต่อโดย token ในฐานยังใช้ได้, session หมดอายุถูกซ่อนและเข้า protected ไม่ได้ และ logout ที่ request ล้มเหลวยังมีพฤติกรรม redirect เดิมพร้อม session ที่ยัง active ดู [ผล workflow](mobile-auth-onboarding-account-pr07/workflows.json)

## ภาพก่อนและหลัง

เทียบภาพที่ 390×844 และ 1440×900 ด้วย fixture และจุดเลื่อนเดียวกัน ภาพ settings, security และ session รอให้ protected navigation โหลดเสร็จและ toast เข้าสู่ระบบปิดก่อนจับภาพ ตัวเลขใน session เป็นเวลาและข้อมูล loopback สังเคราะห์ของแต่ละรอบ ภาพ 320×568 และ 568×320 เพิ่มสำหรับ landing และ sign-in ภาพแนวนอนของ landing จับจากด้านบนเอกสาร โดยเลื่อนต่อเพื่อดูภาพเต็มและคำบรรยาย

| สถานะที่ 390×844 | ก่อน | หลัง |
| --- | --- | --- |
| Public landing | [ก่อน](mobile-auth-onboarding-account-pr07/before/landing-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/landing-390x844.webp) |
| Sign-in | [ก่อน](mobile-auth-onboarding-account-pr07/before/signin-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/signin-390x844.webp) |
| Forgot-password | [ก่อน](mobile-auth-onboarding-account-pr07/before/forgot-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/forgot-390x844.webp) |
| ผลขอลิงก์ | [ก่อน](mobile-auth-onboarding-account-pr07/before/forgot-feedback-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/forgot-feedback-390x844.webp) |
| Reset-password | [ก่อน](mobile-auth-onboarding-account-pr07/before/reset-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/reset-390x844.webp) |
| Reset ไม่มี token | [ก่อน](mobile-auth-onboarding-account-pr07/before/reset-error-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/reset-error-390x844.webp) |
| คำเชิญครู | [ก่อน](mobile-auth-onboarding-account-pr07/before/teacher-invite-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/teacher-invite-390x844.webp) |
| คำเชิญแอดมิน | [ก่อน](mobile-auth-onboarding-account-pr07/before/admin-invite-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/admin-invite-390x844.webp) |
| คำเชิญหมดอายุ | [ก่อน](mobile-auth-onboarding-account-pr07/before/invite-error-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/invite-error-390x844.webp) |
| โปรไฟล์ครู | [ก่อน](mobile-auth-onboarding-account-pr07/before/teacher-profile-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/teacher-profile-390x844.webp) |
| Wizard | [ก่อน](mobile-auth-onboarding-account-pr07/before/school-setup-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/school-setup-390x844.webp) |
| สรุป | [ก่อน](mobile-auth-onboarding-account-pr07/before/school-summary-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/school-summary-390x844.webp) |
| ตั้งค่าบัญชี | [ก่อน](mobile-auth-onboarding-account-pr07/before/settings-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/settings-390x844.webp) |
| เปลี่ยนรหัสผ่าน | [ก่อน](mobile-auth-onboarding-account-pr07/before/security-settings-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/security-settings-390x844.webp) |
| Session | [ก่อน](mobile-auth-onboarding-account-pr07/before/sessions-390x844.webp) | [หลัง](mobile-auth-onboarding-account-pr07/after/sessions-390x844.webp) |

ภาพ desktop ใช้ suffix 1440x900 เทียบตำแหน่งภาพประกอบ โครง navbar และความกว้างการ์ดจากรายการไฟล์ ชุดภาพมี 34 คู่ และ manifest เก็บ SHA-256 ของไฟล์ทุกภาพ [ภาพก่อน](mobile-auth-onboarding-account-pr07/before/) · [ภาพหลัง](mobile-auth-onboarding-account-pr07/after/) · [Manifest](mobile-auth-onboarding-account-pr07/manifest.json)

## ข้อจำกัดและสิ่งที่พบในซอร์สเดิม

- ขนาด viewport และการลดพื้นที่จอเป็นการทดสอบบน Chrome ผ่าน Playwright/CDP การแสดงคีย์บอร์ดจริงของ iOS Safari และ Android รวมถึง screen reader บนอุปกรณ์จริงยังไม่ได้ตรวจ
- พื้นหลังเขียวกับข้อความขาวของปุ่ม auth บางจุดยังมี contrast ต่ำกว่าเป้า WCAG AA ตามการตรวจคู่สีจากซอร์ส PR นี้รักษารูปลักษณ์สีของ auth และคู่สี brand cyan กับข้อความเข้มตามสัญญาเดิม
- ผลแก้ callback normalization ที่พบในรีวิว PR #42 อยู่ในหัวข้อด้านล่าง
- การเพิ่มและตรวจสิทธิ์ roster ใช้ PostgreSQL integration เงื่อนไขโรงเรียนถูกปิดและความเป็นเจ้าของ session ข้ามบัญชีอ้างอิง server guards และนโยบายเดิม รอบ browser นี้ไม่ได้จำลองทุกการเปลี่ยนสิทธิ์และทุก failure ของระบบฐานข้อมูล
- การแสดง IP แบบเต็มใน metadata เดิมยังพบได้ตาม unit test เวิร์กโฟลว์นี้รักษาข้อมูลใน ManagedSession และยังไม่เปลี่ยนนโยบาย masking
- เทสต์และหลักฐานนี้เป็นของ PR07 ส่วน workflow นำเข้าและคำปรึกษาใช้โค้ดเดิมจาก baseline ไม่มีการแตะ shared dialog หรือ primitive ของ PR01–PR06

## ผลแก้ callback จากรีวิว PR #42

ผู้รีวิวยืนยันความคลาดเคลื่อนของการ normalize URL ใน Node.js ด้วย origin สังเคราะห์บน HEAD `e04921a0c3c3bb7b6ba36989b436b752dfc7a603` โค้ดเดิมตรวจ origin ของ URL ที่ parse ครั้งแรก แล้วส่งค่าที่ประกอบจาก pathname, search และ hash ให้ router.push ค่าที่ประกอบใหม่อาจถูกตีความเป็น network-path reference เมื่อนำไป parse อีกครั้ง ซอร์สของ Next.js ที่ติดตั้งจริงรุ่น 16.4.5 แสดงว่า App Router parse ค่า href จาก router.push ด้วย URL API แล้วจำแนก external navigation จาก origin ของผลลัพธ์

แก้ใน `getSafeCallbackUrl` โดยตรวจทั้งรูปแบบนำเข้าและปลายทางที่ serialize แล้ว ค่าปลายทางต้องเป็น root-relative, ต้องไม่เป็น network-path reference และเมื่อนำไป parse อีกครั้งต้องมี origin เดียวกับแอป ค่าไม่ปลอดภัยหรือรูปแบบกำกวม เช่น percent escape ไม่ครบหรือ backslash ดิบใน path ใช้ fallback `/dashboard` เดิม ส่วน path ภายในที่ผ่านการ normalize รวมถึง query และ fragment ยังส่งต่อได้ตามเดิม

| การตรวจ | ผลจริง |
| --- | --- |
| Regression บน HEAD เดิม | 5 จาก 18 เคสล้มเหลวตามคาด รวม 4 เคสของอักขระกำกวมและ 1 เคสที่จำลอง origin ต่างกันจากการอ่านปลายทางรอบสุดท้าย |
| Vitest หลังแก้ | 85 เคสผ่านใน 9 ไฟล์ รวม callback 18 เคส และเทสต์ mobile-auth ที่ตรวจ duplicate submission และ error feedback |
| Git, ESLint และ TypeScript | `git diff --check`, ESLint สำหรับ SignInForm และ `npm run typecheck` ผ่าน การระบุไฟล์เทสต์ในคำสั่ง ESLint แจ้งว่า config ของ repo ข้ามไฟล์นั้น |
| Production build | `npm run build` ผ่านด้วย Next.js 16.4.5 |
| Chrome production | Chrome 158.0.8127.38, PostgreSQL 16 และ Redis 7 ชั่วคราว ใช้บัญชีสังเคราะห์และ browser context ใหม่ในแต่ละเคส ตรวจ POST sign-in ตอบ 200 และตรวจ URL จริงทั้งหลังนำทางและหลัง reload ทั้ง 8 เคสผ่าน |

Chrome เก็บ query ที่ encode แล้วและ fragment สำหรับ callback ภายใน และเปิด `/settings` ได้หลัง normalize dot segments ทั้งแบบปกติและแบบ encode ค่า absolute ภายนอก, protocol-relative, percent escape ไม่ครบ, backslash กำกวม และค่าที่หายไปไปยัง `/dashboard` บน origin ของแอป เบราว์เซอร์บล็อก request ที่ออกนอก origin และไม่พยายามนำทางข้าม origin ในชุดทดสอบนี้ หลักฐานของ bypass มาจากการทดสอบ Node.js ของผู้รีวิวและการอ่านซอร์ส การตรวจ browser รอบนี้ยืนยันพฤติกรรมหลังแก้ในกรณีควบคุมและกรณี fallback ตามตาราง

### งาน release-hardening สำหรับ logout

`components/auth/LogoutButton.tsx` นำทางใน `finally` โดยไม่ได้ตรวจสถานะตอบกลับของ signout การตรวจ production เดิมโดยจำลอง request ล้มเหลวยืนยันว่า session ยังใช้งานได้ งานแก้ควรแยกจาก callback remediation และต้องได้รับอนุมัติจากเจ้าของ repository ก่อนเปลี่ยนพฤติกรรม logout
