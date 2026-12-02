"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
    getSystemAdminStudentIdentifier,
    updateSystemAdminSchool,
    updateSystemAdminStudent,
} from "@/lib/actions/system-admin.actions";
import type {
    SchoolEntityResult,
    StudentEntityResult,
    SystemEntityResult,
} from "@/lib/actions/system-admin/types";
import { getGenderLabel, getStudentStatusLabel } from "./labels";
import {
    FormShell,
    ReasonField,
    SelectField,
    TextField,
    type SelectOption,
} from "./SystemFormFields";
import { isValidNationalId, isValidNationalIdPaste, NATIONAL_ID_ERROR_MESSAGE, normalizeNationalIdInput } from "@/lib/utils/national-id";
import { Button } from "@/components/ui/Button";

interface SystemEditFormProps {
    entity: SchoolEntityResult | StudentEntityResult;
    onSaved: (entity: SystemEntityResult) => void;
    onCancel: () => void;
}

export function SystemEditForm({
    entity,
    onSaved,
    onCancel,
}: SystemEditFormProps) {
    if (entity.type === "school") {
        return (
            <SchoolEditForm
                entity={entity}
                onSaved={onSaved}
                onCancel={onCancel}
            />
        );
    }
    return (
        <StudentEditForm
            entity={entity}
            onSaved={onSaved}
            onCancel={onCancel}
        />
    );
}

function SchoolEditForm({ entity, onSaved, onCancel }: SystemEditFormProps) {
    const school = entity as SchoolEntityResult;
    const [name, setName] = useState(school.name);
    const [province, setProvince] = useState(school.province ?? "");
    const [reason, setReason] = useState("");
    const [isPending, startTransition] = useTransition();

    const save = () => {
        startTransition(async () => {
            const result = await updateSystemAdminSchool({
                id: school.id,
                expectedUpdatedAt: school.updatedAt.toISOString(),
                name,
                province,
                reason,
            });
            if (!result.success || !result.updated) {
                toast.error(result.message);
                return;
            }
            toast.success(result.message);
            onSaved(result.updated);
            onCancel();
        });
    };

    return (
        <FormShell
            isPending={isPending}
            onCancel={onCancel}
            onSave={save}
        >
            <TextField label="ชื่อโรงเรียน" value={name} onChange={setName} />
            <TextField label="จังหวัด" value={province} onChange={setProvince} />
            <ReasonField value={reason} onChange={setReason} />
        </FormShell>
    );
}

function StudentEditForm({ entity, onSaved, onCancel }: SystemEditFormProps) {
    const student = entity as StudentEntityResult;
    const [form, setForm] = useState({
        studentId: student.studentId,
        firstName: student.firstName,
        lastName: student.lastName,
        gender: student.gender ?? "",
        age: student.age?.toString() ?? "",
        class: getInitialClassValue(student),
        status: student.status,
        reason: "",
    });
    const [isPending, startTransition] = useTransition();
    const [identifier, setIdentifier] = useState<{ original: string; draft: string } | null>(null);
    const [pasteRejected, setPasteRejected] = useState(false);
    const [identifierPending, startIdentifierTransition] = useTransition();
    const nationalId = identifier && identifier.draft !== identifier.original ? identifier.draft : undefined;
    const invalidIdentifier = pasteRejected || (nationalId !== undefined && nationalId !== "" && !isValidNationalId(nationalId));

    function loadIdentifier(): void {
        startIdentifierTransition(async () => {
            const result = await getSystemAdminStudentIdentifier(student.id);
            if (result.status === "success") {
                const value = result.data.nationalId ?? "";
                setIdentifier({ original: value, draft: value });
            } else toast.error("ไม่สามารถเปิดเลขประจำตัวนักเรียนได้");
        });
    }

    function editIdentifier(value: string): void {
        setPasteRejected(false);
        setIdentifier((current) => current && { ...current, draft: normalizeNationalIdInput(value) ?? value });
    }

    const update = (key: keyof typeof form, value: string) => {
        setForm((current) => ({ ...current, [key]: value }));
    };

    const save = () => {
        if (invalidIdentifier) {
            toast.error(NATIONAL_ID_ERROR_MESSAGE);
            return;
        }
        startTransition(async () => {
            const result = await updateSystemAdminStudent({
                id: student.id,
                expectedUpdatedAt: student.updatedAt.toISOString(),
                ...form,
                ...(nationalId === undefined ? {} : { nationalId: nationalId === "" ? null : nationalId }),
            });
            if (!result.success || !result.updated) {
                toast.error(result.message);
                return;
            }
            toast.success(result.message);
            onSaved(result.updated);
            onCancel();
        });
    };

    return (
        <FormShell
            isPending={isPending || identifierPending}
            onCancel={onCancel}
            onSave={save}
        >
            <TextField
                label="รหัสนักเรียน"
                value={form.studentId}
                onChange={(value) => update("studentId", value)}
            />
            {identifier === null ? (
                <div className="space-y-1">
                    <p className="text-xs text-body">{student.nationalIdMasked ?? "ยังไม่มีเลขประจำตัว"}</p>
                    <Button type="button" variant="secondary" onClick={loadIdentifier} disabled={isPending || identifierPending} aria-busy={identifierPending}>
                        {identifierPending ? "กำลังโหลดเลขประจำตัว…" : "เปิดเลขประจำตัวเพื่อแก้ไข"}
                    </Button>
                </div>
            ) : (
                <TextField
                    label="เลขประจำตัวประชาชน / G-Code"
                    value={identifier.draft}
                    onChange={editIdentifier}
                    onPaste={(event) => {
                        const valid = isValidNationalIdPaste(event.currentTarget, event.clipboardData.getData("text"));
                        setPasteRejected(!valid);
                        if (!valid) {
                            event.preventDefault();
                            toast.error(NATIONAL_ID_ERROR_MESSAGE);
                        }
                    }}
                    invalid={invalidIdentifier}
                    placeholder={`${NATIONAL_ID_ERROR_MESSAGE} หากยังไม่มีให้เว้นว่าง`}
                />
            )}
            <TextField
                label="ชื่อ"
                value={form.firstName}
                onChange={(value) => update("firstName", value)}
            />
            <TextField
                label="นามสกุล"
                value={form.lastName}
                onChange={(value) => update("lastName", value)}
            />
            <SelectField
                label="เพศ"
                value={form.gender}
                options={[
                    { value: "", label: getGenderLabel(null) },
                    { value: "MALE", label: getGenderLabel("MALE") },
                    { value: "FEMALE", label: getGenderLabel("FEMALE") },
                ]}
                onChange={(value) => update("gender", value)}
            />
            <TextField
                label="อายุ"
                value={form.age}
                inputMode="numeric"
                onChange={(value) => update("age", value)}
            />
            <SelectField
                label="ห้อง"
                value={form.class}
                options={getClassOptions(student)}
                onChange={(value) => update("class", value)}
            />
            <SelectField
                label="สถานะนักเรียน"
                value={form.status}
                options={[
                    { value: "ACTIVE", label: getStudentStatusLabel("ACTIVE") },
                    { value: "RESIGNED", label: getStudentStatusLabel("RESIGNED") },
                    { value: "TRANSFERRED", label: getStudentStatusLabel("TRANSFERRED") },
                    { value: "GRADUATED", label: getStudentStatusLabel("GRADUATED") },
                ]}
                onChange={(value) => update("status", value)}
            />
            <ReasonField
                value={form.reason}
                onChange={(value) => update("reason", value)}
            />
        </FormShell>
    );
}

function getInitialClassValue(student: StudentEntityResult): string {
    const hasCurrentClass = student.classOptions.some(
        (option) => option.name === student.class,
    );
    return hasCurrentClass ? student.class : "";
}

function getClassOptions(student: StudentEntityResult): SelectOption[] {
    if (student.classOptions.length === 0) {
        return [
            {
                value: "",
                label: "ยังไม่มีห้องเรียนที่สร้างไว้",
                disabled: true,
            },
        ];
    }

    const options = student.classOptions.map((option) => ({
        value: option.name,
        label: option.name,
    }));

    if (getInitialClassValue(student)) return options;
    return [{ value: "", label: "เลือกห้องเรียน" }, ...options];
}
