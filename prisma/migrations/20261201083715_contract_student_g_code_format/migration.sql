-- One statement keeps the lock, guard and DDL in the same PostgreSQL transaction.
DO $$
BEGIN
    LOCK TABLE "students" IN ACCESS EXCLUSIVE MODE;

    IF EXISTS (
        SELECT 1 FROM "students"
        WHERE "nationalId" IS NOT NULL AND "nationalId" !~ '^([0-9]{13}|G[0-9]{12})$'
    ) THEN
        RAISE EXCEPTION 'Student identifier contract blocked by incompatible stored values';
    END IF;

    ALTER TABLE "students"
        DROP CONSTRAINT "students_national_id_format_check",
        ALTER COLUMN "nationalId" TYPE VARCHAR(13),
        ADD CONSTRAINT "students_national_id_format_check"
            CHECK ("nationalId" IS NULL OR "nationalId" ~ '^([0-9]{13}|G[0-9]{12})$');
END;
$$;
