"use client";

import { useId, useState, useTransition, type FormEvent, type ReactElement } from "react";
import { toast } from "sonner";
import { Button, ButtonSpinner } from "@/components/ui/Button";
import {
    STUDENT_IDENTIFIER_CLEAR_REASON_OPTION,
    STUDENT_IDENTIFIER_EDIT_REASON_OPTIONS,
} from "@/lib/constants/student-identifier";
import { getStudentIdentifierForEdit, updateStudentIdentifier } from "@/lib/actions/student/mutations";
import { isValidNationalId, isValidNationalIdPaste, NATIONAL_ID_ERROR_MESSAGE, normalizeNationalIdInput } from "@/lib/utils/national-id";

export function StudentIdentifierEditor({ studentId, activePhqResultId }: {
    studentId: string;
    activePhqResultId: string;
}): ReactElement {
    const inputId = useId();
    const hintId = useId();
    const reasonId = useId();
    const [pending, startTransition] = useTransition();
    const [identifier, setIdentifier] = useState<{ masked: string | null; updatedAt: string } | null>(null);
    const [value, setValue] = useState("");
    const [pasteRejected, setPasteRejected] = useState(false);
    const [reason, setReason] = useState("");
    const [confirmClear, setConfirmClear] = useState(false);
    const reasonOptions = confirmClear ? [STUDENT_IDENTIFIER_CLEAR_REASON_OPTION] : STUDENT_IDENTIFIER_EDIT_REASON_OPTIONS;
    const hasReason = reasonOptions.some((option) => option.value === reason);
    const canSaveIdentifier = !pasteRejected && isValidNationalId(value);

    function close(): void {
        setIdentifier(null);
        setValue("");
        setPasteRejected(false);
        setReason("");
        setConfirmClear(false);
    }

    function load(): void {
        if (pending) return;
        startTransition(async () => {
            try {
                const result = await getStudentIdentifierForEdit(studentId);
                if (result.success) setIdentifier(result);
                else toast.error(result.message);
            } catch {
                toast.error("ไม่สามารถโหลดข้อมูลเลขประจำตัวได้");
            }
        });
    }

    function save(nationalId: string | null): void {
        if (!identifier || pending || !hasReason) return;
        startTransition(async () => {
            try {
                const result = await updateStudentIdentifier(studentId, {
                    nationalId, expectedUpdatedAt: identifier.updatedAt, reason,
                }, { activePhqResultId });
                if (result.success) {
                    close();
                    toast.success(result.message);
                } else {
                    toast.error(result.message);
                }
            } catch {
                toast.error("ไม่สามารถบันทึกเลขประจำตัวได้ กรุณาลองใหม่อีกครั้ง");
            }
        });
    }

    function submit(event: FormEvent<HTMLFormElement>): void {
        event.preventDefault();
        if (!confirmClear && canSaveIdentifier) save(value);
    }

    function updateValue(input: string): void {
        setPasteRejected(false);
        setValue(normalizeNationalIdInput(input) ?? input);
    }

    if (!identifier) {
        return <Button type="button" variant="secondary" disabled={pending} aria-busy={pending} onClick={load}>
            {pending && <ButtonSpinner />}
            {pending ? "กำลังโหลดเลขประจำตัว…" : "จัดการเลขประจำตัว"}
        </Button>;
    }

    return (
        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-subtle bg-surface p-4" aria-busy={pending}>
            <p className="text-sm text-body">
                {identifier.masked ? `เลขปัจจุบัน ${identifier.masked}` : "ยังไม่มีเลขประจำตัว"}
            </p>
            <label htmlFor={inputId} className="block text-sm font-semibold text-heading">เลขประจำตัวประชาชน / G-Code</label>
            <input
                id={inputId}
                value={value}
                onChange={(event) => updateValue(event.target.value)}
                onPaste={(event) => {
                    const valid = isValidNationalIdPaste(event.currentTarget, event.clipboardData.getData("text"));
                    setPasteRejected(!valid);
                    if (!valid) {
                        event.preventDefault();
                        toast.error(NATIONAL_ID_ERROR_MESSAGE);
                    }
                }}
                disabled={pending || confirmClear}
                aria-describedby={hintId}
                aria-invalid={pasteRejected || (value !== "" && !canSaveIdentifier)}
                autoComplete="off"
                className="w-full rounded-xl border border-control hover:border-focus focus:border-focus disabled:border-disabled-border disabled:bg-disabled-surface disabled:text-disabled-text px-3 py-2 text-sm text-heading placeholder:text-muted-on-tint aria-invalid:border-danger focus:outline-none focus:ring-2 focus:ring-focus sm:max-w-sm"
            />
            <p id={hintId} className="text-xs text-body">{NATIONAL_ID_ERROR_MESSAGE}</p>
            <label htmlFor={reasonId} className="block text-sm font-semibold text-heading">เหตุผลที่เปลี่ยนเลขประจำตัว</label>
            <select
                id={reasonId}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                disabled={pending}
                required
                className="block w-full rounded-xl border border-control hover:border-focus focus:border-focus disabled:border-disabled-border disabled:bg-disabled-surface disabled:text-disabled-text bg-surface px-3 py-2 text-sm text-heading focus:outline-none focus:ring-2 focus:ring-focus sm:max-w-sm"
            >
                <option value="">เลือกเหตุผล</option>
                {reasonOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            {confirmClear && <p className="text-sm text-body">ยืนยันการล้างเลขประจำตัวของนักเรียนคนนี้</p>}
            <div className="flex flex-wrap gap-2">
                {confirmClear ? (
                    <Button type="button" variant="secondary" disabled={pending || !hasReason} aria-busy={pending} onClick={() => save(null)}>
                        {pending && <ButtonSpinner />}
                        {pending ? "กำลังล้างเลขประจำตัว…" : "ยืนยันการล้างเลข"}
                    </Button>
                ) : (
                    <>
                        <Button type="submit" variant="primary" disabled={pending || !hasReason || !canSaveIdentifier} aria-busy={pending}>
                            {pending && <ButtonSpinner />}
                            {pending ? "กำลังบันทึกเลขประจำตัว…" : "บันทึกเลขประจำตัว"}
                        </Button>
                        {identifier.masked && <Button type="button" variant="secondary" disabled={pending} onClick={() => {
                            setReason("");
                            setConfirmClear(true);
                        }}>ล้างเลขประจำตัว</Button>}
                    </>
                )}
                <Button type="button" variant="secondary" disabled={pending} onClick={close}>ยกเลิก</Button>
            </div>
        </form>
    );
}
