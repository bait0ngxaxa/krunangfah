import type { UserRole, ProjectRole } from "@prisma/client";

export type RosterEntryStatus = "draft" | "pending" | "accepted";

export interface SchoolClassItem {
    id: string;
    name: string;
    /** Count for the selected term; null when the class has no row in it. */
    expectedStudentCount: number | null;
}

export interface TeacherOption {
    id: string; // Teacher.id
    userId: string;
    name: string; // firstName + lastName
    advisoryClass: string;
}

export interface SchoolContextData {
    classes: SchoolClassItem[];
    teachers: TeacherOption[];
}

export interface SchoolSetupResponse {
    success: boolean;
    message: string;
    data?: { schoolId: string };
}

export type ClassRemovalOutcome = "deleted" | "archived";

export interface ClassActionResponse {
    success: boolean;
    message: string;
    data?: SchoolClassItem;
    /** Set by a successful remove: archived classes can be restored by name. */
    outcome?: ClassRemovalOutcome;
}

export interface TeacherRosterItem {
    updatedAt?: Date;
    id: string;
    firstName: string;
    lastName: string;
    email?: string;
    age: number;
    userRole: UserRole;
    advisoryClass: string;
    schoolRole: string;
    projectRole: ProjectRole;
    inviteSent: boolean;
    status: RosterEntryStatus;
}

export interface RosterActionResponse {
    success: boolean;
    message: string;
    data?: TeacherRosterItem;
}
