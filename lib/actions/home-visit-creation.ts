import { Prisma } from "@prisma/client";
import type { HomeVisitPhotoData } from "@/lib/actions/home-visit.actions";
import {
    canMutateAcademicYearContext,
    LATEST_CARE_RECORD_ONLY_MESSAGE,
} from "@/lib/actions/care-record-current-policy";
import { verifyStudentAccessForUser } from "@/lib/security/student-access";
import { isDateWithinAcademicYear } from "@/lib/utils/academic-year";
import { hashRequest } from "@/lib/utils/request-hash";
import {
    HOME_VISIT_ACADEMIC_YEAR_DATE_ERROR_MESSAGE,
    type CreateHomeVisitInput,
} from "@/lib/validations/home-visit.validation";
import type { UserRole } from "@/types/auth.types";

export type CreateHomeVisitResult =
    | { status: "success"; visitId: string; replayed?: never; photos?: never }
    | {
          status: "success";
          visitId: string;
          replayed: true;
          photos: HomeVisitPhotoData[];
      }
    | { status: "rejected" | "conflict" | "unavailable"; message: string }
    | { status: "unconfirmed" };

interface HomeVisitActor {
    id: string;
    role: UserRole;
}

interface CreationScope {
    actorId: string;
    scopeHash: string;
}

/**
 * Runs inside the caller's Serializable transaction. Access is checked before
 * the receipt is read, so a revoked actor learns nothing about an old request.
 */
export async function createOrReplayHomeVisit(
    tx: Prisma.TransactionClient,
    input: CreateHomeVisitInput,
    actor: HomeVisitActor,
): Promise<CreateHomeVisitResult> {
    const access = await verifyStudentAccessForUser(
        {
            studentId: input.studentId,
            userId: actor.id,
            userRole: actor.role,
            mode: "manage",
        },
        tx,
    );
    if (!access.allowed || !access.schoolId) {
        return { status: "rejected", message: access.error || "ไม่มีสิทธิ์เข้าถึง" };
    }

    const scope: CreationScope = {
        actorId: actor.id,
        scopeHash: hashRequest([
            "home-visit-scope-v1",
            actor.id,
            access.schoolId,
            input.studentId,
        ]),
    };
    const receipt = await tx.homeVisitCreationReceipt.findUnique({
        where: { key: input.idempotencyKey },
    });
    return receipt
        ? replayVisit(tx, input, scope, receipt)
        : createVisit(tx, input, scope);
}

async function replayVisit(
    tx: Prisma.TransactionClient,
    input: CreateHomeVisitInput,
    { actorId, scopeHash }: CreationScope,
    receipt: Prisma.HomeVisitCreationReceiptGetPayload<object>,
): Promise<CreateHomeVisitResult> {
    // An omitted term on replay uses the committed term, even if the default
    // term or latest screening has changed since the original write.
    if (
        receipt.scopeHash !== scopeHash ||
        (input.academicYearId && input.academicYearId !== receipt.academicYearId)
    ) {
        return { status: "rejected", message: "ไม่สามารถใช้คำขอบันทึกนี้ได้" };
    }
    if (
        receipt.fingerprint !==
        fingerprintCreation(input, scopeHash, receipt.academicYearId)
    ) {
        return {
            status: "conflict",
            message: "คำขอนี้ถูกใช้กับข้อมูลอื่นแล้ว กรุณาตรวจสอบรายการล่าสุด",
        };
    }

    const visit = await tx.homeVisit.findUnique({
        where: {
            id: receipt.visitId,
            studentId: input.studentId,
            academicYearId: receipt.academicYearId,
            createdById: actorId,
            deletedAt: null,
        },
        select: {
            id: true,
            photos: {
                select: {
                    id: true,
                    fileName: true,
                    fileUrl: true,
                    fileType: true,
                    fileSize: true,
                },
                orderBy: { uploadedAt: "asc" },
            },
        },
    });
    return visit
        ? { status: "success", visitId: visit.id, replayed: true, photos: visit.photos }
        : {
              status: "unavailable",
              message: "คำขอนี้เคยบันทึกแล้ว แต่รายการไม่พร้อมใช้งาน",
          };
}

async function createVisit(
    tx: Prisma.TransactionClient,
    input: CreateHomeVisitInput,
    { actorId, scopeHash }: CreationScope,
): Promise<CreateHomeVisitResult> {
    const { studentId, visitDate, description, nextScheduledDate } = input;
    const academicYear = await tx.academicYear.findFirst({
        where: input.academicYearId ? { id: input.academicYearId } : { isCurrent: true },
        select: { id: true, startDate: true, endDate: true },
    });
    if (!academicYear) {
        return { status: "rejected", message: "ไม่พบปี/เทอมสำหรับบันทึกนี้" };
    }
    if (!isDateWithinAcademicYear(visitDate, academicYear)) {
        return { status: "rejected", message: HOME_VISIT_ACADEMIC_YEAR_DATE_ERROR_MESSAGE };
    }
    if (!(await canMutateAcademicYearContext(studentId, academicYear.id, tx))) {
        return { status: "rejected", message: LATEST_CARE_RECORD_ONLY_MESSAGE };
    }

    const teacher = await getTeacherSnapshot(tx, actorId);
    const visitNumbers = await tx.homeVisit.aggregate({
        where: { studentId },
        _max: { visitNumber: true },
    });
    const visit = await tx.homeVisit.create({
        data: {
            studentId,
            academicYearId: academicYear.id,
            visitNumber: (visitNumbers._max.visitNumber ?? 0) + 1,
            visitDate,
            description,
            nextScheduledDate,
            ...teacher,
            createdById: actorId,
        },
        select: { id: true },
    });
    await tx.homeVisitCreationReceipt.create({
        data: {
            key: input.idempotencyKey,
            scopeHash,
            fingerprint: fingerprintCreation(input, scopeHash, academicYear.id),
            academicYearId: academicYear.id,
            visitId: visit.id,
        },
    });
    return { status: "success", visitId: visit.id };
}

async function getTeacherSnapshot(
    tx: Prisma.TransactionClient,
    userId: string,
): Promise<{ teacherName: string; teacherRole: string }> {
    const user = await tx.user.findUnique({
        where: { id: userId },
        select: {
            role: true,
            teacher: {
                select: { firstName: true, lastName: true, advisoryClass: true },
            },
        },
    });
    const teacherName = user?.teacher
        ? `${user.teacher.firstName} ${user.teacher.lastName}`
        : "ไม่ระบุ";

    if (user?.role === "school_admin") {
        return { teacherName, teacherRole: "ครูนางฟ้า" };
    }
    if (user?.role === "class_teacher" && user.teacher?.advisoryClass) {
        return {
            teacherName,
            teacherRole: `ครูประจำชั้น ห้อง ${user.teacher.advisoryClass}`,
        };
    }
    return { teacherName, teacherRole: "ไม่ระบุ" };
}

// The teacher snapshot is excluded: renaming a teacher must not break a replay.
function fingerprintCreation(
    input: CreateHomeVisitInput,
    scopeHash: string,
    academicYearId: string,
): string {
    return hashRequest([
        "home-visit-create-v1",
        input.idempotencyKey,
        scopeHash,
        academicYearId,
        input.visitDate.toISOString(),
        input.description,
        input.nextScheduledDate?.toISOString() ?? null,
    ]);
}

/** Only a serialization failure, or a lost race for the key or visit number. */
export function isRetryableHomeVisitCreateError(error: unknown): boolean {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
    if (error.code === "P2034") return true;
    if (error.code !== "P2002") return false;
    const target = error.meta?.target;
    return Array.isArray(target) && (
        (target.length === 1 && target[0] === "key") ||
        (target.length === 2 && target.includes("studentId") && target.includes("visitNumber"))
    );
}
