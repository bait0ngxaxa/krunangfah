import type { SchoolInfoFieldsProps } from "../types";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";

export function SchoolInfoFields({
    register,
    errors,
}: SchoolInfoFieldsProps): React.ReactNode {
    return (
        <>
            <div>
                <label
                    htmlFor="age"
                    className="block text-sm font-semibold text-body mb-2"
                >
                    อายุ <span className="text-red-500">*</span>
                </label>
                <input
                    {...register("age", { valueAsNumber: true })}
                    type="number"
                    id="age"
                    min="18"
                    inputMode="numeric"
                    aria-invalid={!!errors.age}
                    aria-describedby={errors.age ? "age-error" : undefined}
                    className="w-full px-4 py-3 border-2 border-control rounded-xl hover:border-focus focus:border-focus focus:ring-2 focus:ring-focus transition-colors outline-none bg-surface shadow-sm text-heading placeholder:text-muted-on-tint"
                    placeholder="กรอกอายุ"
                />
                {errors.age && (
                    <p
                        id="age-error"
                        className="mt-1 break-words text-sm font-medium text-red-500"
                    >
                        {errors.age.message}
                    </p>
                )}
            </div>

            <div>
                <label
                    htmlFor="schoolRole"
                    className="block text-sm font-semibold text-body mb-2"
                >
                    บทบาทหน้าที่ในโรงเรียน{" "}
                    <span className="text-red-500">*</span>
                </label>
                <input
                    {...register("schoolRole")}
                    id="schoolRole"
                    type="text"
                    maxLength={INPUT_LIMITS.teacher.schoolRole}
                    aria-invalid={!!errors.schoolRole}
                    aria-describedby={
                        errors.schoolRole ? "schoolRole-error" : undefined
                    }
                    className="w-full px-4 py-3 border-2 border-control rounded-xl hover:border-focus focus:border-focus focus:ring-2 focus:ring-focus transition-colors outline-none bg-surface shadow-sm text-heading placeholder:text-muted-on-tint"
                    placeholder="เช่น ครูประจำชั้น, หัวหน้ากลุ่มสาระ"
                />
                {errors.schoolRole && (
                    <p
                        id="schoolRole-error"
                        className="mt-1 break-words text-sm font-medium text-red-500"
                    >
                        {errors.schoolRole.message}
                    </p>
                )}
            </div>
        </>
    );
}
