import type { Prisma } from "@prisma/client";
import { normalizeEmail } from "@/lib/utils/email";

// Lock one global identity before any school or actor rows. $executeRaw
// discards PostgreSQL's void result. The lock ends at commit or rollback.
export async function lockEmail(tx: Prisma.TransactionClient, email: string): Promise<void> {
    await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(
            hashtextextended('krunangfah:email:' || ${normalizeEmail(email)}::text, 0)
        )
    `;
}
