import type { SchoolClassItem } from "@/types/school-setup.types";
import type { BulkAddPreview, ClassNameStatus } from "./bulk-class-plan";
import type { ArchiveCheckStatus } from "./useArchivedClassNames";

// Re-export for convenience
export type { SchoolClassItem };

export interface ClassListEditorProps {
    initialClasses: SchoolClassItem[];
    academicYears?: AcademicYearOption[];
    lockAcademicYearSelection?: boolean;
    onUpdate?: (classes: SchoolClassItem[]) => void;
    readOnly?: boolean;
}

export interface AcademicYearOption {
    id: string;
    year: number;
    semester: number;
    isCurrent: boolean;
}

export type StudentCountSaveResult =
    | { ok: true; expectedStudentCount: number }
    | { ok: false; message: string };

export interface BulkAddFailure {
    name: string;
    message: string;
}

/** What actually happened to each requested name in the last bulk add. */
export interface BulkAddResult {
    added: string[];
    /** Archived names this batch brought back; the preview said "จะกู้คืน". */
    restored: string[];
    existing: string[];
    failed: BulkAddFailure[];
}

/** Classes just added; `token` changes on every add so the list can react. */
export interface ClassReveal {
    ids: ReadonlyArray<string>;
    token: number;
}

export interface SingleClassAddState {
    inputValue: string;
    studentCountValue: string;
    isAdding: boolean;
    error: string | null;
    setInputValue: (value: string) => void;
    setStudentCountValue: (value: string) => void;
    handleAdd: () => Promise<void>;
}

export interface BulkClassAddState {
    bulkGrade: string;
    bulkCount: string;
    bulkStudentCount: string;
    isAdding: boolean;
    error: string | null;
    result: BulkAddResult | null;
    setBulkGrade: (value: string) => void;
    setBulkCount: (value: string) => void;
    setBulkStudentCount: (value: string) => void;
    handleBulkAdd: () => Promise<void>;
    handleRetryFailed: () => Promise<void>;
}

export interface UseClassListReturn {
    classes: SchoolClassItem[];
    errorMsg: string | null;
    recentlyAddedIds: ReadonlySet<string>;
    reveal: ClassReveal | null;
    single: SingleClassAddState;
    bulk: BulkClassAddState;
    handleRemove: (id: string, name: string) => Promise<void>;
    handleUpdateStudentCount: (
        id: string,
        name: string,
        expectedStudentCount: number,
    ) => Promise<StudentCountSaveResult>;
}

export interface SingleClassAdderProps extends SingleClassAddState {
    /** Status of the typed name; null while the name is empty. */
    nameStatus: ClassNameStatus | null;
    archiveCheck: ArchiveCheckStatus;
}

export interface BulkClassAdderProps extends BulkClassAddState {
    preview: BulkAddPreview;
    archiveCheck: ArchiveCheckStatus;
    /** e.g. "ปีการศึกษา 2569 เทอม 2"; omitted when no term is selectable. */
    targetTermLabel?: string;
}

export interface ClassGroupListProps {
    classes: SchoolClassItem[];
    readOnly: boolean;
    /** Row state is scoped to this key so nothing leaks across terms. */
    termKey?: string;
    recentlyAddedIds?: ReadonlySet<string>;
    reveal?: ClassReveal | null;
    onRemove: (id: string, name: string) => void;
    onStudentCountChange: (
        id: string,
        name: string,
        expectedStudentCount: number,
    ) => Promise<StudentCountSaveResult>;
}
