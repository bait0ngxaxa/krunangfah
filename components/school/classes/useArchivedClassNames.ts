"use client";

import { useEffect, useState, useTransition } from "react";
import { getArchivedSchoolClassNames } from "@/lib/actions/school-setup.actions";

/** `unavailable`: the check failed, so adding may restore a class unannounced. */
export type ArchiveCheckStatus = "loading" | "ready" | "unavailable";

export interface ArchivedClassNames {
    names: ReadonlySet<string>;
    status: ArchiveCheckStatus;
    markActive: (names: ReadonlyArray<string>) => void;
    markArchived: (name: string) => void;
}

const NO_NAMES: ReadonlySet<string> = new Set();

/**
 * Loaded once per editor mount (archiving is school-wide, not per term) and
 * then kept in sync locally from add/restore and remove results.
 */
export function useArchivedClassNames(enabled: boolean): ArchivedClassNames {
    const [names, setNames] = useState<ReadonlySet<string>>(NO_NAMES);
    const [status, setStatus] = useState<ArchiveCheckStatus>(
        enabled ? "loading" : "ready",
    );
    const [, startTransition] = useTransition();

    useEffect(() => {
        if (!enabled) return;
        startTransition(async () => {
            const result = await getArchivedSchoolClassNames().catch(
                () => null,
            );
            if (
                result?.status === "success" ||
                result?.status === "empty"
            ) {
                setNames(new Set(result.data));
                setStatus("ready");
                return;
            }
            setStatus("unavailable");
        });
    }, [enabled]);

    return {
        names,
        status,
        markActive: (activeNames) => {
            if (activeNames.length === 0) return;
            setNames((previous) => {
                const next = new Set(previous);
                activeNames.forEach((name) => next.delete(name));
                return next;
            });
        },
        markArchived: (name) => {
            setNames((previous) => new Set([...previous, name]));
        },
    };
}
