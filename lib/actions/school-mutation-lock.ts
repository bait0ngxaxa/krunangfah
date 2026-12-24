import type { Prisma, User } from "@prisma/client";

// Read Committed. Acquire this lock before reading dependent records so a
// waiter sees the previous holder's committed invites, roster and users.
export async function lockSchool(tx: Prisma.TransactionClient, id: string): Promise<boolean> {
    const [school] = await tx.$queryRaw<{ disabledAt: Date | null }[]>`
        SELECT "disabledAt" FROM schools WHERE id = ${id} FOR NO KEY UPDATE
    `;
    return school?.disabledAt === null;
}

type Actor = Pick<User, "role" | "isPrimary" | "schoolId">;

export async function lockSchoolActor(
    tx: Prisma.TransactionClient,
    userId: string,
): Promise<Actor | undefined> {
    const [actor] = await tx.$queryRaw<Actor[]>`
        SELECT role::text, "isPrimary", "schoolId" FROM users
        WHERE id = ${userId} AND "deletedAt" IS NULL FOR SHARE
    `;
    return actor;
}
