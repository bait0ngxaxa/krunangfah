import type { Prisma } from "@prisma/client";
import { ERROR_MESSAGES } from "@/lib/constants/error-messages";
import { verifyStudentAccessForUser } from "@/lib/security/student-access";

const ACCESS_DENIED_MESSAGE = "ไม่มีสิทธิ์เข้าถึงข้อมูลนี้";

export type StudentCareAccess =
    | { allowed: true; schoolId: string }
    | { allowed: false; message: string };

/**
 * Decides from stored state whether the actor may change this student's
 * counseling and home visit records. It takes no role, because the session may
 * predate a role change. Mutations and creation replays call it with their
 * transaction client in every attempt, before writing or returning a record.
 *
 * system_admin stays read-only here; its own care-record tools are separate.
 */
export async function authorizeStudentCareChange(
    client: Pick<Prisma.TransactionClient, "student" | "user">,
    studentId: string,
    actorId: string,
): Promise<StudentCareAccess> {
    const actor = await client.user.findUnique({
        where: { id: actorId },
        select: { role: true, deletedAt: true },
    });
    if (!actor || actor.deletedAt) {
        return { allowed: false, message: ACCESS_DENIED_MESSAGE };
    }
    if (actor.role === "system_admin") {
        return {
            allowed: false,
            message: ERROR_MESSAGES.role.systemAdminReadonly("แก้ไขข้อมูล"),
        };
    }

    const access = await verifyStudentAccessForUser(
        { studentId, userId: actorId, userRole: actor.role, mode: "manage" },
        client,
    );
    return access.allowed && access.schoolId
        ? { allowed: true, schoolId: access.schoolId }
        : { allowed: false, message: access.error || ACCESS_DENIED_MESSAGE };
}
