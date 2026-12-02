"use client";

import { useState, useTransition } from "react";
import { Monitor, ShieldCheck, Smartphone, XCircle } from "lucide-react";
import { toast } from "sonner";
import {
    listMySessions,
    revokeOtherSessions,
    revokeSessionById,
} from "@/lib/actions/session-management.actions";
import { ButtonSpinner, buttonVariants } from "@/components/ui/Button";
import type { ManagedSession } from "@/types/profile.types";

type SessionOperation = { kind: "refresh" | "others" } | { kind: "revoke"; sessionId: string };

interface SessionManagementPanelProps {
    initialSessions: ManagedSession[];
}

function formatDate(value: Date): string {
    return new Intl.DateTimeFormat("th-TH", {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(value));
}

function getDeviceIcon(label: string): typeof Smartphone | typeof Monitor {
    return label.includes("มือถือ") || label.includes("แท็บเล็ต")
        ? Smartphone
        : Monitor;
}

export function SessionManagementPanel({
    initialSessions,
}: SessionManagementPanelProps) {
    const [sessions, setSessions] = useState(initialSessions);
    const [isPending, startTransition] = useTransition();

    const [operation, setOperation] = useState<SessionOperation | null>(null);
    const active = isPending ? operation : null;

    function runSessionAction(owner: SessionOperation, action: () => Promise<void>): void {
        if (isPending) return;

        setOperation(owner);
        startTransition(async () => {
            try {
                await action();
            } catch {
                toast.error("ไม่สามารถอัปเดตข้อมูล session ได้ กรุณาลองใหม่อีกครั้ง");
            }
        });
    }

    function refreshSessions(): void {
        runSessionAction({ kind: "refresh" }, async () => {
            const result = await listMySessions();
            if (result.status === "transient_error") {
                toast.error(
                    `${result.message ?? "ไม่สามารถโหลด session ได้"} รหัสอ้างอิง: ${result.requestId}`,
                );
                return;
            }
            if (
                result.status === "forbidden" ||
                result.status === "not_found"
            ) {
                toast.error(result.message ?? "ไม่มีสิทธิ์โหลด session");
                return;
            }
            setSessions(result.data);
        });
    }

    function revokeSession(sessionId: string): void {
        runSessionAction({ kind: "revoke", sessionId }, async () => {
            const result = await revokeSessionById(sessionId);
            if (!result.success) {
                toast.error(result.message);
                return;
            }
            setSessions(result.sessions);
            toast.success(result.message);
        });
    }

    function revokeOthers(): void {
        runSessionAction({ kind: "others" }, async () => {
            const result = await revokeOtherSessions();
            if (!result.success) {
                toast.error(result.message);
                return;
            }
            setSessions(result.sessions);
            toast.success(result.message);
        });
    }

    const otherSessionCount = sessions.filter((session) => !session.isCurrent)
        .length;

    return (
        <div className="space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h3 className="text-base font-semibold text-heading">
                        อุปกรณ์ที่เข้าสู่ระบบอยู่
                    </h3>
                    <p className="text-sm text-body mt-1">
                        ตรวจสอบและออกจากระบบอุปกรณ์ที่ไม่ได้ใช้งาน
                    </p>
                </div>
                <div className="grid gap-2 sm:flex">
                    <button
                        type="button"
                        onClick={refreshSessions}
                        disabled={isPending}
                        aria-busy={active?.kind === "refresh"}
                        className={buttonVariants({
                            variant: "secondary",
                            className: "px-4 py-2 text-sm max-sm:min-h-11",
                        })}
                    >
                        {active?.kind === "refresh" && <ButtonSpinner />}
                        รีเฟรช
                    </button>
                    <button
                        type="button"
                        onClick={revokeOthers}
                        disabled={isPending || otherSessionCount === 0}
                        aria-busy={active?.kind === "others"}
                        className={buttonVariants({
                            variant: "danger",
                            className: "px-4 py-2 text-sm max-sm:min-h-11",
                        })}
                    >
                        {active?.kind === "others" && <ButtonSpinner />}
                        ออกจากระบบอุปกรณ์อื่น
                    </button>
                </div>
            </div>

            {isPending && (
                <p role="status" className="text-sm text-body">
                    กำลังอัปเดตข้อมูล session…
                </p>
            )}

            <div aria-busy={isPending} className="divide-y divide-subtle rounded-xl border border-subtle">
                {sessions.map((session) => {
                    const revoking = active?.kind === "revoke" && active.sessionId === session.id;
                    const DeviceIcon = getDeviceIcon(session.userAgentLabel);
                    return (
                        <div
                            key={session.id}
                            className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                            <div className="flex min-w-0 gap-3">
                                <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                                    <DeviceIcon className="h-5 w-5" aria-hidden="true" />
                                </div>
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="min-w-0 break-words font-semibold text-heading">
                                            {session.userAgentLabel}
                                        </p>
                                        {session.isCurrent && (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                                                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                                เครื่องนี้
                                            </span>
                                        )}
                                    </div>
                                    <p className="mt-1 text-sm text-body">
                                        ใช้งานล่าสุด{" "}
                                        {formatDate(session.lastActivityAt)}
                                    </p>
                                    <p className="break-words text-xs text-muted-on-tint">
                                        หมดอายุ {formatDate(session.expiresAt)}
                                        {session.lastIpPrefix
                                            ? ` · ${session.lastIpPrefix.includes("/") ? "เครือข่าย" : "IP"} ${session.lastIpPrefix}`
                                            : ""}
                                    </p>
                                </div>
                            </div>

                            {!session.isCurrent && (
                                <button
                                    type="button"
                                    onClick={() => revokeSession(session.id)}
                                    disabled={isPending}
                                    aria-busy={revoking}
                                    className="ui-button ui-button--danger inline-flex shrink-0 items-center justify-center gap-2 rounded-full border max-sm:min-h-11 px-4 py-2 text-sm font-semibold transition-colors"
                                >
                                    {revoking ? <ButtonSpinner /> : <XCircle className="h-4 w-4" aria-hidden="true" />}
                                    ออกจากระบบ
                                </button>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
