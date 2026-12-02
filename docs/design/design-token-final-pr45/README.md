# ผลตรวจ F06–F08 บน Chrome

ทดสอบ React components และ CSS ที่คอมไพล์จาก `app/globals.css` ใน Chrome ด้วยข้อมูลสังเคราะห์และคำตอบที่ควบคุมเวลาได้ ตัวอย่างนี้จำลอง Next.js navigation และขอบเขต server action เพื่อให้ตรวจสถานะระหว่างรอได้ ใช้ viewport 1440 × 900, 390 × 844 และ 320 × 568 ตามลำดับ

| ข้อรีวิว | สิ่งที่ตรวจ | ภาพ |
| --- | --- | --- |
| F06 | Tile มีชื่อภายใน accessibility tree ทั้งก่อนและระหว่างอัปโหลด ที่ 320 พิกเซล ข้อความไทยขึ้นสองบรรทัดและ tile คงขนาด 77.33 × 77.33 พิกเซล ที่ 390 พิกเซล tile คงขนาด 100.66 × 100.66 พิกเซล เมื่ออัปโหลดพลาด ปุ่มกลับมาใช้งานได้ ระหว่างลองไฟล์เดิมมีเฉพาะปุ่มลองซ้ำที่ busy | [ก่อนอัปโหลด 320](photo-idle-320.webp) · [กำลังอัปโหลด 320](photo-uploading-320.webp) · [กำลังอัปโหลด 390](photo-uploading-390.webp) · [กู้คืนหลังล้มเหลว](photo-failure-390.webp) · [กำลังลองไฟล์เดิม](photo-retrying-390.webp) |
| F07 | เมื่อค้นหาไม่สำเร็จ ปุ่มลองซ้ำยังแสดงบริบทของข้อผิดพลาด ขณะรอ ปุ่มลองซ้ำ disabled และ busy ปุ่มค้นหา disabled และไม่ busy หลังคำขอสำเร็จแสดงผลการค้นหาและเปิดใช้งานปุ่มค้นหา | [ค้นหาไม่สำเร็จ](search-failed.webp) · [กำลังลองซ้ำ](search-retrying.webp) · [ค้นหาสำเร็จ](search-completed.webp) |
| F08 | ปุ่มลองใหม่ยังอยู่ทั้งเมื่อประวัติว่างและมีรายการ ข้อความและ spinner แสดงระหว่างรอ เมื่อสำเร็จข้อความผิดพลาดหายไป เมื่อคำขอถูกปฏิเสธปุ่มกลับมาใช้งานได้และประวัติเดิมยังแสดง | [ประวัติว่าง 390](audit-empty-retrying.webp) · [มีประวัติ 1440](audit-populated-retrying.webp) |

| สถานะ | พื้นหลัง | ข้อความและ spinner | ขอบ |
| --- | --- | --- | --- |
| Secondary pending | `#E7F6F3` | `#086D70` | `#458A84` |
| Danger pending | `#FDECEF` | `#B42335` | `#B42335` |
| Disabled | `#E5ECEB` | `#52646A` | `#CFDAD7` |

ตรวจจาก computed styles ว่า opacity เป็น 1 ปุ่ม pending ใช้ foreground เดียวกับ spinner และ hover หรือ active ไม่เปลี่ยนสีขณะรอ การกด native button ที่ disabled ไม่เพิ่มคำขอ Spinner หยุดหมุนเมื่อเปิด reduced motion และหมุนเมื่อใช้ค่าปกติ การวัดพบว่าเนื้อหาอยู่ในขอบปุ่มและ viewport ไม่มี horizontal overflow ในทุกตัวอย่าง [ข้อมูลการวัดจาก Chrome และชื่อ accessibility](computed-styles.json)

การตรวจนี้ครอบคลุม UI ของสามกรณีโดยใช้ fixture การใส่ไฟล์เกิดผ่าน file input จริงใน browser ส่วนการบีบอัด การส่งขึ้น storage และการเข้าระบบใช้ขอบเขตจำลอง การทดสอบ request ID, เงื่อนไข stale response และ cursor ใช้ unit tests ที่ควบคุมผลตอบกลับของแต่ละคำขอ
