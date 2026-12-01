BEGIN;

ALTER TABLE "students"
    DROP CONSTRAINT "students_national_id_format_check",
    ADD CONSTRAINT "students_national_id_format_check"
        CHECK ("nationalId" IS NULL OR "nationalId" ~ '^([0-9]{13}|G[0-9]{12,13})$');

COMMIT;
