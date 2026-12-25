export const ERROR_MESSAGES = {
    role: {
        systemAdminReadonly: (action: string): string =>
            `system_admin ไม่มีสิทธิ์${action}`,
        systemAdminReadonlyActivity: "system_admin ไม่มีสิทธิ์แก้ไขข้อมูลกิจกรรม",
        systemAdminUploadWorksheet: "system_admin ไม่มีสิทธิ์อัปโหลดใบงาน",
        systemAdminDeleteWorksheet: "system_admin ไม่มีสิทธิ์ลบใบงาน",
    },
    upload: {
        unconfirmed:
            "ยังยืนยันผลการอัปโหลดไม่ได้ กรุณากดลองอัปโหลดอีกครั้ง ระบบจะตรวจสอบไฟล์เดิมและไม่บันทึกซ้ำ",
        requestDeleted:
            "ไฟล์จากคำขอนี้ถูกลบไปแล้ว กรุณาเลือกไฟล์ใหม่หากต้องการอัปโหลดอีกครั้ง",
    },
    activity: {
        staleData:
            "ข้อมูลนี้ถูกแก้ไขแล้ว กรุณาตรวจสอบข้อมูลล่าสุดก่อนบันทึกอีกครั้ง",
        editBaselineRequired:
            "หน้านี้ไม่ใช่เวอร์ชันล่าสุด กรุณาคัดลอกข้อความที่กรอกไว้ แล้วโหลดหน้าใหม่ก่อนบันทึกอีกครั้ง",
        latestOnly: "ทำกิจกรรมได้เฉพาะผลคัดกรองล่าสุดของนักเรียน",
        roundOneOnly: "กิจกรรมช่วยเหลือมีได้เฉพาะผลคัดกรองครั้งที่ 1",
        classTeacherReferredLocked:
            "นักเรียนคนนี้ถูกส่งต่อแล้ว ครูประจำชั้นไม่สามารถทำกิจกรรมต่อได้",
        notOpen: "กิจกรรมนี้ยังไม่เปิดให้ทำ กรุณารีเฟรชหน้าแล้วลองใหม่",
        alreadySubmitted: "กิจกรรมนี้ส่งใบงานครบแล้ว กรุณารีเฟรชหน้าแล้วลองใหม่",
        worksheetLimitReached: (requiredCount: number): string =>
            `อัปโหลดใบงานครบ ${requiredCount} ไฟล์แล้ว หากต้องการเปลี่ยนไฟล์ให้ลบไฟล์เดิมก่อน`,
    },
} as const;

