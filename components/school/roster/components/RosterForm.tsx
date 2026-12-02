"use client";

import { Plus, X, UserPlus, Check, Pencil } from "lucide-react";
import {
    USER_ROLE_OPTIONS,
    PROJECT_ROLE_OPTIONS,
} from "@/lib/constants/roles";
import { INPUT_LIMITS } from "@/lib/constants/input-limits";
import type { RosterFormProps } from "../types";

export function RosterForm({
    editingId,
    isSubmitting,
    isDirty,
    userRoleValue,
    advisoryClassValue,
    schoolClasses,
    register,
    errors,
    handleSubmit,
    setValue,
    onSubmit,
    onCancel,
}: RosterFormProps) {
    const submitDisabled = isSubmitting || (editingId !== null && !isDirty);

    return (
        <form
            onSubmit={handleSubmit(onSubmit)}
            className="p-5 bg-surface rounded-2xl border-2 border-control shadow-sm space-y-4"
        >
            <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-bold text-accent flex items-center gap-1.5">
                    {editingId ? (
                        <>
                            <Pencil className="w-4 h-4" />
                            แก้ไขข้อมูลครู
                        </>
                    ) : (
                        <>
                            <UserPlus className="w-4 h-4" />
                            เพิ่มครู
                        </>
                    )}
                </span>
                <button
                    type="button"
                    onClick={onCancel}
                    className="text-muted-on-tint hover:text-body cursor-pointer"
                >
                    <X className="w-4 h-4" />
                </button>
            </div>

            {/* Row 1: Name + Age */}
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 sm:gap-3">
                <div className="col-span-1 sm:col-span-2">
                    <input
                        {...register("firstName")}
                        maxLength={INPUT_LIMITS.teacher.firstName}
                        placeholder="ชื่อ *"
                        className="w-full px-4 py-2 border-2 border-control rounded-xl text-sm outline-none focus:border-focus focus:ring-2 focus:ring-focus bg-surface shadow-sm text-heading placeholder:text-muted-on-tint transition-colors"
                    />
                    {errors.firstName && (
                        <p className="mt-0.5 text-xs text-red-500">
                            {errors.firstName.message}
                        </p>
                    )}
                </div>
                <div className="col-span-1 sm:col-span-2">
                    <input
                        {...register("lastName")}
                        maxLength={INPUT_LIMITS.teacher.lastName}
                        placeholder="นามสกุล *"
                        className="w-full px-4 py-2 border-2 border-control rounded-xl text-sm outline-none focus:border-focus focus:ring-2 focus:ring-focus bg-surface shadow-sm text-heading placeholder:text-muted-on-tint transition-colors"
                    />
                    {errors.lastName && (
                        <p className="mt-0.5 text-xs text-red-500">
                            {errors.lastName.message}
                        </p>
                    )}
                </div>
                <div className="col-span-1 sm:col-span-1">
                    <input
                        {...register("age", { valueAsNumber: true })}
                        type="number"
                        placeholder="อายุ *"
                        min={18}
                        max={100}
                        className="w-full px-4 py-2 border-2 border-control rounded-xl text-sm outline-none focus:border-focus focus:ring-2 focus:ring-focus bg-surface shadow-sm text-heading placeholder:text-muted-on-tint transition-colors"
                    />
                    {errors.age && (
                        <p className="mt-0.5 text-xs text-red-500">
                            {errors.age.message}
                        </p>
                    )}
                </div>
            </div>

            {/* Row 2: Email + User Role */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
                <div>
                    <input
                        {...register("email")}
                        type="email"
                        placeholder="อีเมล *"
                        className="w-full px-4 py-2 border-2 border-control rounded-xl text-sm outline-none focus:border-focus focus:ring-2 focus:ring-focus bg-surface shadow-sm text-heading placeholder:text-muted-on-tint transition-colors"
                    />
                    {errors.email && (
                        <p className="mt-0.5 text-xs text-red-500">
                            {errors.email.message}
                        </p>
                    )}
                </div>
                <div>
                    <select
                        {...register("userRole")}
                        className="w-full px-4 py-2 border-2 border-control rounded-xl text-sm outline-none focus:border-focus focus:ring-2 focus:ring-focus bg-surface shadow-sm text-heading transition-colors truncate"
                    >
                        <option value="">ประเภทครู *</option>
                        {USER_ROLE_OPTIONS.map((r) => (
                            <option key={r.value} value={r.value}>
                                {r.label}
                            </option>
                        ))}
                    </select>
                    {errors.userRole && (
                        <p className="mt-0.5 text-xs text-red-500">
                            {errors.userRole.message}
                        </p>
                    )}
                </div>
            </div>

            {/* Row 3: Advisory Class (only for class_teacher) + School Role */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
                {userRoleValue === "class_teacher" ? (
                    <div>
                        <select
                            value={advisoryClassValue}
                            onChange={(e) =>
                                setValue("advisoryClass", e.target.value, {
                                    shouldDirty: true,
                                    shouldValidate: true,
                                })
                            }
                            className="w-full px-4 py-2 border border-control rounded-xl text-sm outline-none focus:ring-2 focus:ring-focus focus:border-focus bg-surface shadow-sm text-heading transition-base truncate"
                        >
                            <option value="">เลือกห้องที่ปรึกษา *</option>
                            {schoolClasses.map((c) => (
                                <option key={c.id} value={c.name}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                        {errors.advisoryClass && (
                            <p className="mt-0.5 text-xs text-red-500">
                                {errors.advisoryClass.message}
                            </p>
                        )}
                    </div>
                ) : (
                    <div>
                        <input
                            {...register("schoolRole")}
                            maxLength={INPUT_LIMITS.teacher.schoolRole}
                            placeholder="บทบาทในโรงเรียน *"
                            className="w-full px-3 py-2 border-2 border-control rounded-lg text-sm outline-none focus:border-focus focus:ring-2 focus:ring-focus bg-surface text-heading placeholder:text-muted-on-tint"
                        />
                        {errors.schoolRole && (
                            <p className="mt-0.5 text-xs text-red-500">
                                {errors.schoolRole.message}
                            </p>
                        )}
                    </div>
                )}
                {userRoleValue === "class_teacher" ? (
                    <div>
                        <input
                            {...register("schoolRole")}
                            maxLength={INPUT_LIMITS.teacher.schoolRole}
                            placeholder="บทบาทในโรงเรียน *"
                            className="w-full px-3 py-2 border-2 border-control rounded-lg text-sm outline-none focus:border-focus focus:ring-2 focus:ring-focus bg-surface text-heading placeholder:text-muted-on-tint"
                        />
                        {errors.schoolRole && (
                            <p className="mt-0.5 text-xs text-red-500">
                                {errors.schoolRole.message}
                            </p>
                        )}
                    </div>
                ) : (
                    <div /> /* spacer for school_admin */
                )}
            </div>

            {/* Row 4: Project Role (radio buttons) */}
            <div>
                <label className="block text-sm font-semibold text-body mb-2">
                    บทบาทในโครงการครูนางฟ้า{" "}
                    <span className="text-red-500">*</span>
                </label>
                <div className="flex flex-wrap gap-3 bg-surface p-3 rounded-xl border-2 border-subtle shadow-sm">
                    {PROJECT_ROLE_OPTIONS.map((role) => (
                        <label
                            key={role.value}
                            className="flex items-center gap-1.5 cursor-pointer group"
                        >
                            <div className="relative flex items-center">
                                <input
                                    {...register("projectRole")}
                                    type="radio"
                                    value={role.value}
                                    className="peer h-4 w-4 cursor-pointer appearance-none rounded-full border-2 border-control shadow-sm transition-base checked:border-control checked:bg-action hover:border-focus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                                />
                                <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transform text-on-action opacity-0 peer-checked:opacity-100">
                                    <Check className="h-2 w-2" />
                                </span>
                            </div>
                            <span className="text-sm text-body group-hover:text-accent transition-colors font-medium">
                                {role.label}
                            </span>
                        </label>
                    ))}
                </div>
                {errors.projectRole && (
                    <p className="mt-0.5 text-xs text-red-500">
                        {errors.projectRole.message}
                    </p>
                )}
            </div>

            <button
                type="submit"
                disabled={submitDisabled}
                aria-busy={isSubmitting}
                className="ui-button ui-button--primary w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold transition-colors"
            >
                {editingId ? (
                    <>
                        <Check className="w-4 h-4" />
                        {isSubmitting ? "กำลังบันทึก…" : "บันทึกการแก้ไข"}
                    </>
                ) : (
                    <>
                        <Plus className="w-4 h-4" />
                        {isSubmitting ? "กำลังเพิ่ม…" : "เพิ่มครู"}
                    </>
                )}
            </button>
        </form>
    );
}
