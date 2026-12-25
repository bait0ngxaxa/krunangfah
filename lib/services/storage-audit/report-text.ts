/* eslint-disable security/detect-object-injection -- every key is a member of a fixed union, never input */
import type {
    AuditStatus,
    CategoryReport,
    FindingGroup,
    FindingKind,
    FindingSample,
    OutboxReport,
    StorageAuditReport,
} from "./types";

const STATUS_LABELS: Record<AuditStatus, string> = {
    ok: "ปกติ (OK)",
    warning: "ควรตรวจสอบ (WARNING)",
    critical: "วิกฤต (CRITICAL)",
    error: "ตรวจไม่ครบ (ERROR / INCOMPLETE)",
};

const DIRECTORY_LABELS: Record<CategoryReport["directory"], string> = {
    available: "ตรวจได้",
    unused: "ยังไม่มีโฟลเดอร์และไม่มีแถวอ้างอิง",
    unavailable: "ตรวจไม่ได้",
};

const FINDING_LABELS: Record<FindingKind, string> = {
    missingLiveFile: "ไฟล์ที่ยังใช้งานหายไป",
    liveReferenceNotRegularFile: "แถวที่ยังใช้งานชี้ไปยังสิ่งที่ไม่ใช่ไฟล์ปกติ",
    liveDeletionConflict: "ไฟล์ที่ยังใช้งานมีงานลบค้างอยู่",
    sizeMismatch: "ขนาดไฟล์ไม่ตรงกับฐานข้อมูล",
    liveReferenceWithProcessedDeletion: "แถวที่ยังใช้งานมีงานลบที่จบไปแล้ว",
    sharedOwnership: "ไฟล์เดียวมีเจ้าของที่ยังใช้งานมากกว่าหนึ่งแถว",
    invalidReference: "URL ของแถวที่ยังใช้งานไม่ถูกต้อง",
    orphanCandidate: "ไฟล์ที่อาจไม่มีเจ้าของ",
    processedDeletionFileRemains: "งานลบจบแล้วแต่ไฟล์ยังอยู่",
    retiredFileMissingWithoutJob: "ไฟล์ของบันทึกที่ลบแล้วหายไปโดยไม่มีงานลบ",
    unexpectedEntry: "รายการที่ไม่รู้จักในโฟลเดอร์อัปโหลด",
    invalidCleanupTarget: "งานลบที่มี URL ไม่ถูกต้อง",
    overdueDeletionJob: "งานลบที่ค้างเกินกำหนด",
    repeatedlyFailingDeletionJob: "งานลบที่ล้มเหลวซ้ำหลายครั้ง",
    pendingDeletionFile: "ไฟล์ที่รองานลบตามปกติ",
    retiredFileRetained: "ไฟล์ของบันทึกที่ลบแบบกู้คืนได้ (ยังเก็บไว้)",
    recentUnreferencedFile: "ไฟล์ใหม่ที่ยังไม่มีแถวอ้างอิง",
};

const SEVERITY_LABELS: Record<FindingGroup["severity"], string> = {
    critical: "วิกฤต",
    warning: "เตือน",
    info: "ข้อมูล",
};

const count = (value: number): string => value.toLocaleString("en-US");

function formatBytes(bytes: number): string {
    return bytes < 1024 * 1024
        ? `${count(bytes)} bytes`
        : `${count(bytes)} bytes (${(bytes / (1024 * 1024)).toFixed(1)} MiB)`;
}

function formatAge(seconds: number | null): string {
    if (seconds === null) return "-";
    return `${(seconds / 3_600).toFixed(1)} ชั่วโมง`;
}

function formatCategory([name, report]: [string, CategoryReport]): string[] {
    return [
        `[${name}] ${DIRECTORY_LABELS[report.directory]}`,
        `  แถวที่ยังใช้งาน ${count(report.liveReferences)} | แถวของบันทึกที่ลบแล้ว ${count(report.retiredReferences)}`,
        `  ไฟล์ ${count(report.physicalFiles)} จาก ${count(report.entriesInspected)} รายการ | ขนาดเชิงตรรกะ ${formatBytes(report.logicalBytes)}`,
        `  อาจไม่มีเจ้าของ ${formatBytes(report.orphanCandidateBytes)} | รองานลบ ${formatBytes(report.pendingDeletionBytes)}`,
        `  ตรวจไฟล์ไม่ได้ ${count(report.unverifiedReferences)} แถว, ${count(report.inaccessibleEntries)} รายการ | เปลี่ยนระหว่างตรวจ ${count(report.transientObservations)}`,
        ...(report.futureModifiedFiles > 0
            ? [`  ไฟล์ที่มีเวลาแก้ไขในอนาคต ${count(report.futureModifiedFiles)} (ตรวจนาฬิกาเครื่อง)`]
            : []),
        ...(report.suspectedMountProblem
            ? ["  ! ไฟล์หายทั้งหมดและโฟลเดอร์ว่าง: ตรวจ mount และ working directory ก่อนสรุปว่าไฟล์หาย"]
            : []),
    ];
}

function formatOutbox(outbox: OutboxReport | null): string[] {
    if (!outbox) return ["คิวลบไฟล์: อ่านข้อมูลไม่ได้"];
    const errors = Object.entries(outbox.errorCategories)
        .map(([code, total]) => `${code}=${count(total)}`)
        .join(", ");
    return [
        "คิวลบไฟล์ (FileDeletionOutbox)",
        `  ทั้งหมด ${count(outbox.total)} | จบแล้ว ${count(outbox.processed)} | ยังไม่จบ ${count(outbox.unfinished)}`,
        `  ถึงเวลาแล้ว ${count(outbox.due)} (เป็นการลองซ้ำ ${count(outbox.dueForRetry)}) | รอเวลา ${count(outbox.scheduled)} (เป็นการลองซ้ำ ${count(outbox.waitingForRetry)})`,
        `  ยังไม่เคยลอง ${count(outbox.neverAttempted)} | เคยล้มเหลว ${count(outbox.withFailedAttempts)} | มี error ${count(outbox.withLastError)}${errors ? ` (${errors})` : ""}`,
        `  เกินกำหนด ${count(outbox.overdue)} | ล้มเหลวซ้ำ ${count(outbox.repeatedFailures)} | จำนวนครั้งสูงสุด ${count(outbox.highestAttempts)}`,
        `  งานเก่าสุดอายุ ${formatAge(outbox.oldestUnfinishedAgeSeconds)} | เลยเวลานานสุด ${formatAge(outbox.oldestDueDelaySeconds)}`,
    ];
}

function formatSample({ file, recordType, recordId, detail }: FindingSample): string {
    const record = recordType && recordId ? `${recordType}:${recordId}` : null;
    return `      - ${[file, record, detail].filter((part) => part !== null).join(" | ")}`;
}

function formatFindings({ findings, configuration, complete }: StorageAuditReport): string[] {
    const groups = Object.entries(findings) as [FindingKind, FindingGroup][];
    const lines = groups
        .filter(([, { total }]) => total > 0)
        .flatMap(([kind, { severity, total, omitted, samples }]) => [
            `  [${SEVERITY_LABELS[severity]}] ${FINDING_LABELS[kind]}: ${count(total)}`,
            ...samples.map(formatSample),
            ...(configuration.verbose && omitted > 0
                ? [`      ... ไม่ได้แสดงอีก ${count(omitted)} รายการ`]
                : []),
        ]);
    if (lines.length > 0) return ["ผลที่พบ", ...lines];
    return ["ผลที่พบ", complete ? "  ไม่พบความผิดปกติ" : "  ยังสรุปไม่ได้ เพราะตรวจไม่ครบ"];
}

/** Renders the report for an operator. Every number comes from the JSON report. */
export function formatStorageAuditReport(report: StorageAuditReport): string {
    const { configuration, failures } = report;
    return [
        "ตรวจความสอดคล้องของไฟล์อัปโหลด (อ่านอย่างเดียว ไม่มีการแก้ไขหรือลบ)",
        `เริ่ม ${report.startedAt} | เสร็จ ${report.finishedAt} | ใช้เวลา ${(report.durationMs / 1_000).toFixed(1)} วินาที`,
        `ช่วงผ่อนผัน ${configuration.graceHours} ชั่วโมง | งานลบเกินกำหนดเมื่อเลยเวลา ${configuration.overdueHours} ชั่วโมง`,
        "",
        ...Object.entries(report.categories).flatMap(formatCategory),
        "",
        ...formatOutbox(report.outbox),
        "",
        ...formatFindings(report),
        ...(failures.length > 0
            ? [
                  "",
                  "ขั้นตอนที่ตรวจไม่สำเร็จ (ผลด้านบนอาจไม่ครบ)",
                  ...failures.map(({ phase, code }) => `  - ${phase}: ${code}`),
              ]
            : []),
        "",
        `สรุป: ${STATUS_LABELS[report.status]}`,
        ...(report.status === "error" && report.findingSeverity !== "ok"
            ? [`ระดับของผลที่ยืนยันแล้ว: ${STATUS_LABELS[report.findingSeverity]}`]
            : []),
        ...(!configuration.verbose && report.truncated
            ? ["ใช้ --verbose เพื่อดูตัวอย่างรายการ"]
            : []),
    ].join("\n");
}
