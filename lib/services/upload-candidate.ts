import { randomInt } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { mkdir, unlink, writeFile } from "fs/promises";
import { dirname } from "path";
import { Prisma } from "@prisma/client";
import { logError } from "@/lib/utils/logging";
import {
    isSerializationFailure,
    runSerializableTransaction,
} from "@/lib/utils/serializable-transaction";

/**
 * A physical file written for one upload attempt before any database row
 * refers to it. Both values come from a server-generated name in a managed
 * upload folder, never from the client.
 */
export interface UploadCandidate {
    readonly filePath: string;
    readonly fileUrl: string;
}

/** What one transaction attempt decided about the logical upload. */
export type UploadOutcome<TResult> =
    /** A row for this request exists and refers to `fileUrl`. */
    | { status: "stored"; fileUrl: string; result: TResult }
    /** Nothing was written. */
    | { status: "rejected"; result: TResult };

type UploadStep<TOutcome> = (tx: Prisma.TransactionClient) => Promise<TOutcome>;

export interface UploadPersistence<TResult> {
    /** Return the row this request already created, or create it. Must authorize first. */
    save: UploadStep<UploadOutcome<TResult>>;
    /**
     * Return the row this request already created, a rejection such as a deleted
     * request, or null when the request is unknown. Must authorize first.
     */
    replay: UploadStep<UploadOutcome<TResult> | null>;
    /**
     * The file URL committed under this request's idempotency key. Used only to
     * decide who owns the candidate, so it is not subject to the caller's access.
     */
    findStoredFileUrl: () => Promise<string | null>;
    /** Unique fields allocated by `save`, such as the worksheet number. */
    slotFields: readonly string[];
    maxAttempts: number;
}

export type PersistedUpload<TResult> =
    | { status: "settled"; result: TResult }
    /** The commit outcome is unknown and the candidate file was kept. */
    | { status: "unconfirmed" };

/** The callback finished, but the database never reported the commit result. */
class UnknownCommitError extends Error {
    constructor(cause: unknown) {
        super("Upload commit outcome is unknown", { cause });
        this.name = "UnknownCommitError";
    }
}

function isUniqueConflictOn(error: unknown, fields: readonly string[]): boolean {
    if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2002"
    ) {
        return false;
    }
    const target = error.meta?.target;
    return (
        Array.isArray(target) &&
        target.length === fields.length &&
        fields.every((field) => target.includes(field))
    );
}

/** Writes the candidate file. A failed write leaves nothing behind. */
export async function writeUploadCandidate(
    candidate: UploadCandidate,
    content: Buffer<ArrayBufferLike>,
): Promise<void> {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed managed upload folder
    await mkdir(dirname(candidate.filePath), { recursive: true });
    try {
        // "wx" refuses to open an existing file, so another upload is never overwritten.
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- server-generated name in a managed upload folder
        await writeFile(candidate.filePath, content, { flag: "wx" });
    } catch (error) {
        const alreadyExists =
            error instanceof Error && "code" in error && error.code === "EEXIST";
        if (!alreadyExists) await discardUploadCandidate(candidate);
        throw error;
    }
}

/**
 * Deletes a candidate that no committed row can refer to. It never throws:
 * a leftover file must not replace the upload's own result.
 */
async function discardUploadCandidate(candidate: UploadCandidate): Promise<void> {
    try {
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- server-generated name in a managed upload folder
        await unlink(candidate.filePath);
    } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") return;
        logError("Failed to remove an unused upload file:", error);
    }
}

/**
 * Runs `save` with one bounded retry budget. Every retry follows an error that
 * PostgreSQL itself reported, so the earlier attempt is known to have rolled back.
 */
async function runSave<TResult>({
    save,
    slotFields,
    maxAttempts,
}: UploadPersistence<TResult>): Promise<UploadOutcome<TResult>> {
    for (let attempt = 1; ; attempt++) {
        let commitMayHaveStarted = false;
        try {
            return await runSerializableTransaction(async (tx) => {
                const outcome = await save(tx);
                // Prisma commits only after this callback returns.
                commitMayHaveStarted = outcome.status === "stored";
                return outcome;
            }, 1);
        } catch (error) {
            // After a lost race for the key, the next attempt finds the winner.
            const isRetryable =
                isSerializationFailure(error) ||
                isUniqueConflictOn(error, slotFields) ||
                isUniqueConflictOn(error, ["idempotencyKey"]);
            if (!isRetryable && commitMayHaveStarted) throw new UnknownCommitError(error);
            if (!isRetryable || attempt >= maxAttempts) throw error;
        }
        const backoff = 10 * 2 ** (attempt - 1);
        await delay(backoff + randomInt(backoff));
    }
}

/**
 * Looks for the committed row outside the failed transaction. Finding none
 * proves nothing, because that transaction may still be completing.
 */
async function recoverUnknownCommit<TResult>(
    candidate: UploadCandidate,
    persistence: UploadPersistence<TResult>,
): Promise<PersistedUpload<TResult>> {
    let settled: UploadOutcome<TResult> | null = null;
    try {
        const storedFileUrl = await persistence.findStoredFileUrl();
        // The key is unique and this request wrote no other row. If the key's
        // row has another file, no row can refer to this candidate.
        if (storedFileUrl !== null && storedFileUrl !== candidate.fileUrl) {
            await discardUploadCandidate(candidate);
        }
        settled = await runSerializableTransaction(persistence.replay);
        if (settled && (storedFileUrl !== null || settled.status === "stored")) {
            return { status: "settled", result: settled.result };
        }
    } catch (error) {
        logError("Failed to reconcile an upload with an unknown commit outcome:", error);
    }
    // No row was seen, so the file may belong to a commit still in progress or to
    // an upload that was already deleted and queued. A rejection proves neither.
    // The generated URL holds no personal data and lets an operator find the file.
    logError("Upload is unconfirmed and its file may be unused:", {
        fileUrl: candidate.fileUrl,
    });
    return settled
        ? { status: "settled", result: settled.result }
        : { status: "unconfirmed" };
}

/**
 * Records a written candidate in the database, then settles who owns the file:
 * - stored with this file: keep it
 * - stored with another file, rejected or rolled back: delete it
 * - commit outcome unknown: reconcile, and keep it while any doubt remains
 *
 * Throws only when the last attempt is known to have rolled back.
 */
export async function persistUploadCandidate<TResult>(
    candidate: UploadCandidate,
    persistence: UploadPersistence<TResult>,
): Promise<PersistedUpload<TResult>> {
    let outcome: UploadOutcome<TResult>;
    try {
        outcome = await runSave(persistence);
    } catch (error) {
        if (error instanceof UnknownCommitError) {
            logError("Upload commit was not acknowledged:", error.cause);
            return recoverUnknownCommit(candidate, persistence);
        }
        // Another row already using this URL is the one rollback that must keep the file.
        if (!isUniqueConflictOn(error, ["fileUrl"])) await discardUploadCandidate(candidate);
        throw error;
    }

    if (outcome.status === "rejected" || outcome.fileUrl !== candidate.fileUrl) {
        await discardUploadCandidate(candidate);
    }
    return { status: "settled", result: outcome.result };
}
