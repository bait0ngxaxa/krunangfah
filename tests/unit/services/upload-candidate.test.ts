import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Prisma } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), logError: vi.fn(), failWrite: false }));
vi.mock("@/lib/database/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/utils/logging", () => ({ logError: mocks.logError }));
vi.mock("fs/promises", async (importOriginal) => {
    const actual = await importOriginal<typeof import("fs/promises")>();
    return {
        ...actual,
        writeFile: async (path: string, content: Buffer, options: object) => {
            if (!mocks.failWrite) return actual.writeFile(path, content, options);
            await actual.writeFile(path, content.subarray(0, 2), options);
            throw Object.assign(new Error("disk full"), { code: "ENOSPC" });
        },
    };
});

import { persistUploadCandidate, writeUploadCandidate } from "@/lib/services/upload-candidate";

const CONTENT = Buffer.from("content");
let root: string;
let candidate: { filePath: string; fileUrl: string };

beforeEach(async () => {
    vi.clearAllMocks();
    mocks.failWrite = false;
    root = await mkdtemp(join(tmpdir(), "krunangfah-candidate-"));
    candidate = { filePath: join(root, "a.png"), fileUrl: "/api/uploads/worksheets/a.png" };
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("writeUploadCandidate", () => {
    it("removes a partially written file and reports the write failure", async () => {
        mocks.failWrite = true;
        await expect(writeUploadCandidate(candidate, CONTENT)).rejects.toThrow("disk full");
        expect(await readdir(root)).toEqual([]);
    });

    it("neither overwrites nor deletes a file that already exists", async () => {
        await writeFile(candidate.filePath, "another upload");
        await expect(writeUploadCandidate(candidate, CONTENT)).rejects.toMatchObject({ code: "EEXIST" });
        expect(await readFile(candidate.filePath, "utf8")).toBe("another upload");
    });
});

describe("persistUploadCandidate", () => {
    const save = vi.fn();
    const persist = () => persistUploadCandidate(candidate, {
        save,
        replay: async () => null,
        findStoredFileUrl: async () => null,
        slotFields: ["activityProgressId", "worksheetNumber"],
        maxAttempts: 3,
    });
    const databaseError = (code: string, target?: string[]) =>
        new Prisma.PrismaClientKnownRequestError(code, { code, clientVersion: "test", meta: { target } });

    beforeEach(async () => {
        await writeUploadCandidate(candidate, CONTENT);
        mocks.transaction.mockImplementation((callback: (tx: object) => unknown) => callback({}));
    });

    it.each([
        ["a serialization failure", databaseError("P2034"), 3],
        ["a slot conflict", databaseError("P2002", ["activityProgressId", "worksheetNumber"]), 3],
        ["a request ID conflict", databaseError("P2002", ["idempotencyKey"]), 3],
        ["another unique conflict", databaseError("P2002", ["somethingElse"]), 1],
        ["an ordinary failure", new Error("failed"), 1],
    ])("limits attempts after %s and removes the file", async (_name, error, attempts) => {
        save.mockRejectedValue(error);
        await expect(persist()).rejects.toBe(error);
        expect(save).toHaveBeenCalledTimes(attempts);
        expect(await readdir(root)).toEqual([]);
    });

    it("keeps a file whose URL another row already uses", async () => {
        save.mockRejectedValue(databaseError("P2002", ["fileUrl"]));
        await expect(persist()).rejects.toThrow();
        expect(await readdir(root)).toEqual(["a.png"]);
    });

    it("does not repeat a save whose commit was not acknowledged", async () => {
        save.mockResolvedValue({ status: "stored", fileUrl: candidate.fileUrl, result: "saved" });
        mocks.transaction.mockImplementation(async (callback: (tx: object) => unknown) => {
            await callback({});
            throw new Error("connection lost");
        });
        await expect(persist()).resolves.toEqual({ status: "unconfirmed" });
        expect(save).toHaveBeenCalledOnce();
        expect(await readdir(root)).toEqual(["a.png"]);
    });

    it("treats a serialization failure reported at commit as a rollback", async () => {
        save.mockResolvedValue({ status: "stored", fileUrl: candidate.fileUrl, result: "saved" });
        mocks.transaction.mockImplementationOnce(async (callback: (tx: object) => unknown) => {
            await callback({});
            throw databaseError("P2034");
        });
        await expect(persist()).resolves.toEqual({ status: "settled", result: "saved" });
        expect(save).toHaveBeenCalledTimes(2);
        expect(await readdir(root)).toEqual(["a.png"]);
    });
});
