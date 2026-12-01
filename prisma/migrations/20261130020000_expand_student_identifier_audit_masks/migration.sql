BEGIN;

ALTER TABLE "student_identifier_audit_events"
    DROP CONSTRAINT "student_identifier_audit_masks",
    ADD CONSTRAINT "student_identifier_audit_masks" CHECK (
        ("previousMasked" IS NULL
            OR "previousMasked" ~ '^([*]{9}|G[*]{8,9})[0-9]{4}$'
            OR "previousMasked" IN ('[ปิดบัง]', '[เลขประจำตัว]'))
        AND ("newMasked" IS NULL OR "newMasked" ~ '^([*]{9}|G[*]{8,9})[0-9]{4}$')
    );

COMMIT;
