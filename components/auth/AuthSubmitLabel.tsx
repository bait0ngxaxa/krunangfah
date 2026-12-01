import { Loader2 } from "lucide-react";
import type { ReactElement } from "react";

interface AuthSubmitLabelProps {
    pending: boolean;
    label: string;
    pendingLabel: string;
}

export function AuthSubmitLabel({ pending, label, pendingLabel }: AuthSubmitLabelProps): ReactElement {
    return (
        <>
            <span aria-hidden={pending || undefined} className={pending ? "invisible" : undefined}>{label}</span>
            {pending && (
                <span className="absolute inset-0 flex items-center justify-center gap-2 px-2">
                    <Loader2 className="h-5 w-5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
                    {pendingLabel}
                </span>
            )}
        </>
    );
}
