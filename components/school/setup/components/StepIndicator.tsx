import { Check } from "lucide-react";
import { STEPS } from "../constants";
import type { StepIndicatorProps } from "../types";

export function StepIndicator({ currentStep }: StepIndicatorProps) {
    return (
        <nav
            className="mb-6 sm:mb-8"
            aria-label="ขั้นตอนการตั้งค่าเริ่มต้น"
        >
            <ol className="mx-auto grid grid-cols-4 sm:flex sm:items-center sm:justify-center sm:px-2">
                {STEPS.map(({ label, icon: Icon }, i) => (
                    <li
                        key={label}
                        className="relative flex min-w-0 justify-center sm:items-center"
                        aria-current={i === currentStep ? "step" : undefined}
                    >
                        <div className="flex min-w-0 flex-col items-center gap-1">
                            <div
                                className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-sm font-bold transition-base ${
                                    i < currentStep
                                        ? "bg-[var(--brand-primary)] border-[var(--brand-primary)] text-[var(--brand-on-primary)] shadow-sm"
                                        : i === currentStep
                                          ? "border-[var(--brand-primary)] text-[var(--brand-primary-hover)] bg-cyan-50"
                                          : "border-gray-200 text-gray-400 bg-white"
                                }`}
                            >
                                {i < currentStep ? (
                                    <Check className="w-4 h-4" aria-hidden="true" />
                                ) : (
                                    <Icon className="w-4 h-4" aria-hidden="true" />
                                )}
                            </div>
                            <span
                                className={`min-w-0 break-words px-0.5 text-center text-xs leading-4 sm:whitespace-nowrap sm:px-0 ${i === currentStep ? "font-bold text-emerald-800 sm:font-medium sm:text-[var(--brand-primary-hover)]" : "font-medium text-gray-600 sm:text-gray-400"}`}
                            >
                                {label}
                            </span>
                        </div>
                        {i < STEPS.length - 1 && (
                            <div
                                aria-hidden="true"
                                className={`absolute top-[17px] left-[calc(50%+1.25rem)] h-0.5 w-[calc(100%-2.5rem)] transition-base sm:static sm:mx-2 sm:mb-4 sm:w-16 ${i < currentStep ? "bg-[var(--brand-primary)]" : "bg-gray-200"}`}
                            />
                        )}
                    </li>
                ))}
            </ol>
        </nav>
    );
}
