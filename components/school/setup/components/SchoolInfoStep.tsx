"use client";

import { ButtonSpinner } from "@/components/ui/Button";
import { Building2, ArrowRight } from "lucide-react";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import type { SchoolInfoStepProps } from "../types";

export function SchoolInfoStep({
    register,
    errors,
    isSubmitting,
    serverError,
    onSubmit,
}: SchoolInfoStepProps) {
    return (
        <div className="relative overflow-hidden rounded-2xl border-2 border-subtle bg-surface p-4 shadow-sm sm:p-8">
            <div className="relative z-10 mb-6 flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-2 border-control bg-surface shadow-md">
                    <Building2 className="h-5 w-5 text-accent stroke-[2.5]" />
                </div>
                <div className="min-w-0">
                    <h2 className="break-words text-lg font-bold text-heading">
                        ข้อมูลโรงเรียน
                    </h2>
                    <p className="break-words text-sm text-muted-on-tint">
                        กรอกชื่อและที่ตั้งโรงเรียน
                    </p>
                </div>
            </div>

            <form onSubmit={onSubmit} className="space-y-4" noValidate>
                <div>
                    <label
                        htmlFor="school-name"
                        className="mb-2 block text-sm font-semibold text-body"
                    >
                        ชื่อโรงเรียน{" "}
                        <span className="text-red-500">*</span>
                    </label>
                    <input
                        {...register("name")}
                        id="school-name"
                        type="text"
                        maxLength={INPUT_LIMITS.school.name}
                        placeholder="เช่น โรงเรียนสาธิตมหาวิทยาลัย"
                        aria-invalid={!!errors.name}
                        aria-describedby={
                            errors.name ? "school-name-error" : undefined
                        }
                        autoComplete="organization"
                        className="w-full rounded-xl border-2 border-control px-4 py-3 text-heading outline-none transition-colors placeholder:text-muted-on-tint hover:border-focus focus:border-focus focus:ring-2 focus:ring-focus"
                        disabled={isSubmitting}
                    />
                    {errors.name && (
                        <p
                            id="school-name-error"
                            className="mt-1 break-words text-sm font-medium text-red-500"
                        >
                            {errors.name.message}
                        </p>
                    )}
                </div>

                <div>
                    <label
                        htmlFor="school-province"
                        className="mb-2 block text-sm font-semibold text-body"
                    >
                        จังหวัด{" "}
                        <span className="text-muted-on-tint font-normal">
                            (ไม่บังคับ)
                        </span>
                    </label>
                    <input
                        {...register("province")}
                        id="school-province"
                        type="text"
                        maxLength={INPUT_LIMITS.school.province}
                        placeholder="เช่น กรุงเทพมหานคร"
                        aria-invalid={!!errors.province}
                        aria-describedby={
                            errors.province ? "school-province-error" : undefined
                        }
                        autoComplete="address-level1"
                        className="w-full rounded-xl border-2 border-control px-4 py-3 text-heading outline-none transition-colors placeholder:text-muted-on-tint hover:border-focus focus:border-focus focus:ring-2 focus:ring-focus"
                        disabled={isSubmitting}
                    />
                    {errors.province && (
                        <p
                            id="school-province-error"
                            className="mt-1 break-words text-sm font-medium text-red-500"
                        >
                            {errors.province.message}
                        </p>
                    )}
                </div>

                {serverError && (
                    <p
                        role="alert"
                        className="break-words rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-600"
                    >
                        {serverError}
                    </p>
                )}

                <button
                    type="submit"
                    disabled={isSubmitting}
                    aria-busy={isSubmitting}
                    className="ui-button ui-button--primary flex w-full min-w-0 items-center justify-center gap-2 rounded-xl px-4 py-3 font-bold transition-colors"
                >
                    <span className="min-w-0 break-words">
                        {isSubmitting ? "กำลังบันทึก…" : "ถัดไป"}
                    </span>
                    {isSubmitting ? <ButtonSpinner /> : <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
                </button>
            </form>
        </div>
    );
}
