"use server";

import { unstable_rethrow } from "next/navigation";
import { requireAdmin, requireAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { logError } from "@/lib/utils/logging";
import {
    getSystemAdminValidationMessage,
    systemCareRecordDeleteSchema,
    systemPhqEditSchema,
    systemSchoolEditSchema,
    systemSearchSchema,
    systemStudentCareRecordsSchema,
    systemStudentEditSchema,
    systemTeacherProfileEditSchema,
    systemAuditTimelineSchema,
} from "@/lib/validations/system-admin.validation";
import { handleActionError, handleQueryError } from "./error-handler";
import {
    queryEmpty,
    queryForbidden,
    queryNotFound,
    querySuccess,
    type QueryResult,
} from "./query-result";
import {
    getStudentCareRecords,
    deleteSystemReferral,
    resetSystemActivityProgress,
    saveSystemPhqResult,
    softDeleteSystemCareRecord,
} from "./system-admin/care-records";
import { listSystemAdminEditEvents } from "./system-admin/events";
import {
    updateSystemSchool,
    updateSystemStudent,
} from "./system-admin/mutations";
import { updateSystemTeacherProfile } from "./system-admin/staff-mutations";
import { searchSystemEntities } from "./system-admin/search";
import { listSystemAuditTimeline } from "./system-admin/audit-timeline";
import type {
    SchoolEntityResult,
    StaffEntityResult,
    SystemActivityRecord,
    StudentEntityResult,
    SystemCareRecordResponse,
    SystemAdminEditEventItem,
    SystemEditResponse,
    SystemPhqRecord,
    SystemSearchResult,
    SystemAuditTimelineResponse,
} from "./system-admin/types";

const EMPTY_SYSTEM_SEARCH_RESULT: SystemSearchResult = {
    schools: [],
    staffs: [],
    students: [],
};

export async function searchSystemAdminEntities(
    input: unknown,
): Promise<QueryResult<SystemSearchResult>> {
    try {
        const session = await requireAuth();
        if (session.user.role !== "system_admin") {
            return queryForbidden("ไม่มีสิทธิ์ค้นหาข้อมูลระบบ");
        }
        const parsed = systemSearchSchema.safeParse(input);
        if (!parsed.success) return queryEmpty(EMPTY_SYSTEM_SEARCH_RESULT);
        const result = await searchSystemEntities(parsed.data);
        return result.schools.length === 0 &&
            result.staffs.length === 0 &&
            result.students.length === 0
            ? queryEmpty(result)
            : querySuccess(result);
    } catch (error) {
        return handleQueryError("searchSystemAdminEntities error:", error);
    }
}

export async function updateSystemAdminSchool(
    input: unknown,
): Promise<SystemEditResponse<SchoolEntityResult>> {
    try {
        const parsed = systemSchoolEditSchema.safeParse(input);
        if (!parsed.success) {
            return invalidInput(parsed.error, "ข้อมูลโรงเรียนไม่ถูกต้อง");
        }

        const session = await requireAdmin();
        return updateSystemSchool(parsed.data, {
            id: session.user.id,
            email: session.user.email,
            name: session.user.name,
            role: session.user.role,
        });
    } catch (error) {
        return handleActionError({
            context: "updateSystemAdminSchool error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการแก้ไขโรงเรียน",
            },
        });
    }
}

export async function updateSystemAdminStudent(
    input: unknown,
): Promise<SystemEditResponse<StudentEntityResult>> {
    try {
        const parsed = systemStudentEditSchema.safeParse(input);
        if (!parsed.success) {
            return invalidInput(parsed.error, "ข้อมูลนักเรียนไม่ถูกต้อง");
        }

        const session = await requireAdmin();
        return await updateSystemStudent(parsed.data, {
            id: session.user.id,
            email: session.user.email,
            name: session.user.name,
            role: session.user.role,
        });
    } catch (error) {
        unstable_rethrow(error);
        logError("updateSystemAdminStudent error:", { name: error instanceof Error ? error.name : typeof error });
        return { success: false, message: "เกิดข้อผิดพลาดในการแก้ไขนักเรียน" };
    }
}

export async function getSystemAdminStudentIdentifier(
    studentId: string,
): Promise<QueryResult<{ nationalId: string | null }>> {
    try {
        const { user } = await requireAuth();
        if (user.role !== "system_admin") return queryForbidden("ไม่มีสิทธิ์อ่านเลขประจำตัวนักเรียน");
        const parsed = systemStudentCareRecordsSchema.safeParse({ studentId });
        if (!parsed.success) return queryNotFound();
        const student = await prisma.student.findUnique({
            where: { id: parsed.data.studentId },
            select: { nationalId: true },
        });
        return student ? querySuccess(student) : queryNotFound();
    } catch {
        return queryForbidden("ไม่สามารถเปิดเลขประจำตัวนักเรียนได้");
    }
}

export async function updateSystemAdminTeacherProfile(
    input: unknown,
): Promise<SystemEditResponse<StaffEntityResult>> {
    try {
        const parsed = systemTeacherProfileEditSchema.safeParse(input);
        if (!parsed.success) {
            return invalidInput(parsed.error, "ข้อมูลโปรไฟล์ครูไม่ถูกต้อง");
        }

        const session = await requireAdmin();
        return updateSystemTeacherProfile(parsed.data, toActor(session));
    } catch (error) {
        return handleActionError({
            context: "updateSystemAdminTeacherProfile error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการแก้ไขโปรไฟล์ครู",
            },
        });
    }
}

export async function listSystemAdminEvents(): Promise<
    QueryResult<SystemAdminEditEventItem[]>
> {
    try {
        const session = await requireAuth();
        if (session.user.role !== "system_admin") {
            return queryForbidden("ไม่มีสิทธิ์ดูประวัติระบบ");
        }
        const events = await listSystemAdminEditEvents();
        return events.length === 0 ? queryEmpty(events) : querySuccess(events);
    } catch (error) {
        return handleQueryError("listSystemAdminEvents error:", error);
    }
}

export async function searchSystemAuditTimeline(
    input: unknown,
): Promise<SystemAuditTimelineResponse> {
    try {
        await requireAdmin();
        const parsed = systemAuditTimelineSchema.safeParse(input ?? {});
        if (!parsed.success) {
            return {
                success: false,
                message: "เงื่อนไขค้นหาประวัติไม่ถูกต้อง",
                events: [],
                nextCursor: null,
            };
        }
        return listSystemAuditTimeline(parsed.data);
    } catch (error) {
        return handleActionError({
            context: "searchSystemAuditTimeline error:",
            error,
            fallback: {
                success: false,
                message: "โหลดประวัติรวมไม่สำเร็จ",
                events: [],
                nextCursor: null,
            },
        });
    }
}

export async function getSystemStudentCareRecords(
    input: unknown,
): Promise<QueryResult<SystemCareRecordResponse>> {
    try {
        const session = await requireAuth();
        if (session.user.role !== "system_admin") {
            return queryForbidden("ไม่มีสิทธิ์ดูข้อมูลการดูแลนักเรียน");
        }
        const parsed = systemStudentCareRecordsSchema.safeParse(input);
        if (!parsed.success) {
            return queryNotFound("ไม่พบข้อมูลนักเรียน");
        }
        const records = await getStudentCareRecords(parsed.data.studentId);
        return records
            ? querySuccess(records)
            : queryNotFound("ไม่พบข้อมูลนักเรียน");
    } catch (error) {
        return handleQueryError("getSystemStudentCareRecords error:", error);
    }
}

export async function updateSystemAdminPhq(
    input: unknown,
): Promise<SystemEditResponse<SystemPhqRecord>> {
    try {
        const parsed = systemPhqEditSchema.safeParse(input);
        if (!parsed.success) {
            return invalidInput(parsed.error, "ข้อมูล PHQ ไม่ถูกต้อง");
        }
        const session = await requireAdmin();
        return saveSystemPhqResult(parsed.data, toActor(session));
    } catch (error) {
        return handleActionError({
            context: "updateSystemAdminPhq error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการแก้ไขผล PHQ",
            },
        });
    }
}

export async function resetSystemAdminActivity(
    input: unknown,
): Promise<SystemEditResponse<SystemActivityRecord>> {
    try {
        const parsed = systemCareRecordDeleteSchema.safeParse(input);
        if (!parsed.success) {
            return invalidInput(parsed.error, "ข้อมูลลบกิจกรรมไม่ถูกต้อง");
        }
        const session = await requireAdmin();
        return resetSystemActivityProgress(parsed.data, toActor(session));
    } catch (error) {
        return handleActionError({
            context: "resetSystemAdminActivity error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการล้างผลกิจกรรม",
            },
        });
    }
}

export async function deleteSystemAdminCareRecord(
    targetType: "counselingSession" | "homeVisit",
    input: unknown,
): Promise<SystemEditResponse<null>> {
    try {
        const parsed = systemCareRecordDeleteSchema.safeParse(input);
        if (!parsed.success) {
            return invalidInput(parsed.error, "ข้อมูลลบรายการไม่ถูกต้อง");
        }
        const session = await requireAdmin();
        return softDeleteSystemCareRecord(targetType, parsed.data, {
            id: session.user.id,
            email: session.user.email,
            name: session.user.name,
            role: session.user.role,
        });
    } catch (error) {
        return handleActionError({
            context: "deleteSystemAdminCareRecord error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการลบรายการย่อย",
            },
        });
    }
}

export async function deleteSystemAdminReferral(
    input: unknown,
): Promise<SystemEditResponse<null>> {
    try {
        const parsed = systemCareRecordDeleteSchema.safeParse(input);
        if (!parsed.success) {
            return invalidInput(parsed.error, "ข้อมูลลบรายการไม่ถูกต้อง");
        }
        const session = await requireAdmin();
        return deleteSystemReferral(parsed.data, toActor(session));
    } catch (error) {
        return handleActionError({
            context: "deleteSystemAdminReferral error:",
            error,
            fallback: {
                success: false,
                message: "เกิดข้อผิดพลาดในการลบการส่งต่อ",
            },
        });
    }
}

function invalidInput(
    error: Parameters<typeof getSystemAdminValidationMessage>[0],
    fallback: string,
): SystemEditResponse<never> {
    return {
        success: false,
        message: getSystemAdminValidationMessage(error, fallback),
    };
}

function toActor(session: Awaited<ReturnType<typeof requireAdmin>>) {
    return {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        role: session.user.role,
    };
}
