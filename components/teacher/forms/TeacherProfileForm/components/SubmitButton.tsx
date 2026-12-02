import type { SubmitButtonProps } from "../types";
import { buttonVariants, ButtonSpinner } from "@/components/ui/Button";

export function SubmitButton({
    isLoading,
}: SubmitButtonProps): React.ReactNode {
    return (
        <button
            type="submit"
            disabled={isLoading}
            aria-busy={isLoading}
            className={buttonVariants({
                variant: "primary",
                fullWidth: true,
                className: "min-w-0 px-4 py-3.5 font-bold shadow-sm",
            })}
        >
            {isLoading ? (
                <span className="flex min-w-0 items-center justify-center gap-2">
                    <ButtonSpinner />
                    กำลังบันทึก…
                </span>
            ) : (
                "บันทึกข้อมูล"
            )}
        </button>
    );
}
