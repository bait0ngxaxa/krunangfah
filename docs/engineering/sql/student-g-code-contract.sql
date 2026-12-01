-- Gated migration source. Promote into prisma/migrations only after reconciliation.
BEGIN;

LOCK TABLE "students" IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "students"
        WHERE "nationalId" IS NOT NULL AND "nationalId" !~ '^([0-9]{13}|G[0-9]{12})$'
    ) THEN
        RAISE EXCEPTION 'Student identifier contract blocked by incompatible stored values';
    END IF;
END;
$$;

ALTER TABLE "students"
    DROP CONSTRAINT "students_national_id_format_check",
    ALTER COLUMN "nationalId" TYPE VARCHAR(13),
    ADD CONSTRAINT "students_national_id_format_check"
        CHECK ("nationalId" IS NULL OR "nationalId" ~ '^([0-9]{13}|G[0-9]{12})$');

COMMIT;
