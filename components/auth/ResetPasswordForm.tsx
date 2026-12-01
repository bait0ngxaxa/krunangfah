"use client";

import { useState, type ReactElement } from "react";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { useResetPassword } from "@/hooks/useResetPassword";
import {
    AUTH_INPUT_CLASS,
    AUTH_PRIMARY_BUTTON_CLASS,
} from "@/components/auth/authStyles";

interface ResetPasswordFormProps {
    token: string;
}

interface PasswordVisibilityButtonProps {
    fieldId: string;
    label: string;
    visible: boolean;
    onToggle: () => void;
}

function PasswordVisibilityButton({
    fieldId,
    label,
    visible,
    onToggle,
}: PasswordVisibilityButtonProps): ReactElement {
    const Icon = visible ? EyeOff : Eye;

    return (
        <button
            type="button"
            aria-label={label}
            aria-controls={fieldId}
            aria-pressed={visible}
            onClick={onToggle}
            className={`absolute inset-y-1 right-1 flex w-11 items-center justify-center rounded-full text-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${visible ? "" : "lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100"}`}
        >
            <Icon className="h-5 w-5" aria-hidden="true" />
        </button>
    );
}

export function ResetPasswordForm({ token }: ResetPasswordFormProps): ReactElement {
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmation, setShowConfirmation] = useState(false);
    const { register, handleSubmit, errors, isSubmitting, serverError, onSubmit } =
        useResetPassword(token);

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            {/* Hidden token field */}
            <input type="hidden" {...register("token")} />

            <div>
                <label
                    htmlFor="password"
                    className="block text-base font-medium text-gray-700 mb-2"
                >
                    รหัสผ่านใหม่
                </label>
                <div className="group relative">
                    <input
                        {...register("password")}
                        type={showPassword ? "text" : "password"}
                        id="password"
                        autoComplete="new-password"
                        disabled={isSubmitting}
                        aria-invalid={!!errors.password}
                        aria-describedby={
                            errors.password
                                ? "reset-password-requirement reset-password-error"
                                : "reset-password-requirement"
                        }
                        className={`${AUTH_INPUT_CLASS} pr-14`}
                        placeholder="อย่างน้อย 6 ตัวอักษร"
                    />
                    <PasswordVisibilityButton
                        fieldId="password"
                        label="แสดงรหัสผ่านใหม่"
                        visible={showPassword}
                        onToggle={() => setShowPassword((visible) => !visible)}
                    />
                </div>
                <p id="reset-password-requirement" className="mt-1.5 text-sm text-gray-600 sm:sr-only">
                    อย่างน้อย 6 ตัวอักษร
                </p>
                {errors.password && (
                    <p
                        id="reset-password-error"
                        role="alert"
                        className="mt-1.5 text-sm font-medium text-red-600"
                    >
                        {errors.password.message}
                    </p>
                )}
            </div>

            <div>
                <label
                    htmlFor="confirmPassword"
                    className="block text-base font-medium text-gray-700 mb-2"
                >
                    ยืนยันรหัสผ่านใหม่
                </label>
                <div className="group relative">
                    <input
                        {...register("confirmPassword")}
                        type={showConfirmation ? "text" : "password"}
                        id="confirmPassword"
                        autoComplete="new-password"
                        disabled={isSubmitting}
                        aria-invalid={!!errors.confirmPassword}
                        aria-describedby={
                            errors.confirmPassword
                                ? "reset-confirm-password-error"
                                : undefined
                        }
                        className={`${AUTH_INPUT_CLASS} pr-14`}
                        placeholder="กรอกรหัสผ่านอีกครั้ง"
                    />
                    <PasswordVisibilityButton
                        fieldId="confirmPassword"
                        label="แสดงรหัสผ่านยืนยัน"
                        visible={showConfirmation}
                        onToggle={() => setShowConfirmation((visible) => !visible)}
                    />
                </div>
                {errors.confirmPassword && (
                    <p
                        id="reset-confirm-password-error"
                        role="alert"
                        className="mt-1.5 text-sm font-medium text-red-600"
                    >
                        {errors.confirmPassword.message}
                    </p>
                )}
            </div>

            {serverError && (
                <p
                    className="flex items-start gap-1.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-600"
                    role="status"
                    aria-live="polite"
                >
                    <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                    />
                    <span className="min-w-0 break-words">{serverError}</span>
                </p>
            )}

            <div className="flex justify-center pt-1">
                <button
                    type="submit"
                    disabled={isSubmitting}
                    aria-busy={isSubmitting}
                    className={AUTH_PRIMARY_BUTTON_CLASS}
                >
                    {isSubmitting && (
                        <Loader2
                            className="h-5 w-5 animate-spin"
                            aria-hidden="true"
                        />
                    )}
                    {isSubmitting ? "กำลังรีเซ็ต…" : "ตั้งรหัสผ่านใหม่"}
                </button>
            </div>
        </form>
    );
}
