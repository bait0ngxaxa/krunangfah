import { AlertTriangle } from "lucide-react";
import type { ReactElement } from "react";
import type { ImportWarningStudent } from "../types";

interface NumericStudentIdWarningProps {
    students: ImportWarningStudent[];
}

/**
 * Shown once inside the import confirmation. The client cannot tell which
 * numeric codes already match a student, so the copy asks for a check
 * instead of claiming the codes are wrong.
 */
export function NumericStudentIdWarning({ students }: NumericStudentIdWarningProps): ReactElement {
    return (
        <div
            className="space-y-2 rounded-xl border-2 border-amber-400 bg-amber-100 p-4"
            role="note"
            aria-labelledby="numeric-student-id-warning-title"
        >
            <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                    <p
                        id="numeric-student-id-warning-title"
                        className="break-words text-sm font-bold text-amber-800"
                    >
                        ข้อควรระวังเกี่ยวกับรหัสนักเรียน
                    </p>
                    <p className="break-words text-xs text-amber-800">
                        พบรหัสนักเรียนที่เป็นตัวเลขจำนวน {students.length} รายการ Google Sheets
                        หรือ Excel อาจตัดเลขศูนย์นำหน้ารหัสออกโดยอัตโนมัติ
                        กรุณาตรวจว่ารหัสตรงกับทะเบียนของโรงเรียนก่อนกดยืนยัน
                    </p>
                    <ul className="space-y-1 text-xs text-amber-800">
                        {students.map((student) => (
                            <li key={student.rowKey} className="break-words">
                                {student.studentId} - {student.fullName} ({student.class})
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
        </div>
    );
}
