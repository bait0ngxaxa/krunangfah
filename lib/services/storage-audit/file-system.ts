import { lstat, opendir } from "node:fs/promises";
import { join } from "node:path";
import { MANAGED_UPLOAD_LOCATIONS, type ManagedUploadCategory } from "@/lib/constants/uploads";
import { toSafeErrorCode } from "./error-code";
import type { AuditFailure } from "./types";

export type EntryObservation =
    | {
          kind: "file" | "directory" | "symbolic-link" | "other";
          size: number;
          mtimeMs: number;
          /** Device and inode, which change when another filesystem is mounted here. */
          identity: string;
      }
    | { kind: "missing" }
    | { kind: "inaccessible"; code: string };

/** Everything the audit may do to the disk: read metadata and list names. */
export interface AuditFileSystem {
    inspect(path: string): Promise<EntryObservation>;
    listNames(directory: string): AsyncIterable<string>;
}

async function inspect(path: string): Promise<EntryObservation> {
    try {
        // lstat describes a symbolic link itself and never follows it.
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed storage folder plus a validated file name
        const stats = await lstat(path);
        const kind = stats.isFile()
            ? "file"
            : stats.isDirectory()
              ? "directory"
              : stats.isSymbolicLink()
                ? "symbolic-link"
                : "other";
        return {
            kind,
            size: stats.size,
            mtimeMs: stats.mtimeMs,
            identity: `${stats.dev}:${stats.ino}`,
        };
    } catch (error) {
        const code = toSafeErrorCode(error);
        return code === "ENOENT" ? { kind: "missing" } : { kind: "inaccessible", code };
    }
}

async function* listNames(directory: string): AsyncIterable<string> {
    for await (const entry of await opendir(directory)) yield entry.name;
}

export const nodeAuditFileSystem: AuditFileSystem = { inspect, listNames };

export interface StorageFolder {
    path: string;
    state: "available" | "missing" | "unavailable";
    identity: string | null;
}

export interface StorageLayout {
    folders: Record<ManagedUploadCategory, StorageFolder>;
    failures: AuditFailure[];
}

function describeUnavailable(observation: EntryObservation): string {
    return observation.kind === "inaccessible" ? observation.code : `is-${observation.kind}`;
}

/**
 * Checks each folder on the way to the uploads. A symbolic link is refused, since
 * following it could leave the managed storage.
 */
export async function inspectStorageLayout(
    fileSystem: AuditFileSystem,
    appRoot: string,
): Promise<StorageLayout> {
    const failures: AuditFailure[] = [];
    const uploadsRoot = join(appRoot, ".data", "uploads");
    for (const [phase, path] of [
        ["storage:.data", join(appRoot, ".data")],
        ["storage:uploads", uploadsRoot],
    ] as const) {
        const observation = await fileSystem.inspect(path);
        if (observation.kind === "directory") continue;
        failures.push({ phase, code: describeUnavailable(observation) });
        break;
    }

    const rootAvailable = failures.length === 0;
    const inspectFolder = async (category: ManagedUploadCategory): Promise<StorageFolder> => {
        const path = join(uploadsRoot, category);
        if (!rootAvailable) return { path, state: "unavailable", identity: null };
        const observation = await fileSystem.inspect(path);
        if (observation.kind === "directory") {
            return { path, state: "available", identity: observation.identity };
        }
        if (observation.kind === "missing") return { path, state: "missing", identity: null };
        failures.push({ phase: `storage:${category}`, code: describeUnavailable(observation) });
        return { path, state: "unavailable", identity: null };
    };

    const folders = {} as Record<ManagedUploadCategory, StorageFolder>;
    for (const { category } of MANAGED_UPLOAD_LOCATIONS) {
        // eslint-disable-next-line security/detect-object-injection -- category is a fixed union
        folders[category] = await inspectFolder(category);
    }
    return { folders, failures };
}
