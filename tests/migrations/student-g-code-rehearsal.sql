\set ON_ERROR_STOP on

DO $$
BEGIN
    IF current_database() NOT IN ('krunangfah_gcode_clean', 'krunangfah_gcode_legacy') THEN
        RAISE EXCEPTION 'Use a dedicated disposable G-Code rehearsal database';
    END IF;
END;
$$;

\if :seed
BEGIN;
INSERT INTO schools (id, name, "updatedAt") VALUES ('rehearsal-school', 'Synthetic school', NOW());
INSERT INTO academic_years (id, year, semester, "startDate", "endDate", "updatedAt")
VALUES ('rehearsal-year', 2569, 1, '2026-04-30 17:00', '2026-10-30 17:00', NOW());
INSERT INTO students (id, "studentId", "nationalId", "firstName", "lastName", class, "schoolId", "updatedAt")
VALUES
    ('rehearsal-national', 'N1', '0900000001234', 'Synthetic', 'National', '1', 'rehearsal-school', NOW()),
    ('rehearsal-cleared', 'N2', NULL, 'Synthetic', 'Cleared', '1', 'rehearsal-school', NOW());
\if :legacy
UPDATE students SET "nationalId" = 'G9000000012345' WHERE id = 'rehearsal-cleared';
\endif
INSERT INTO phq_results (
    id, "studentId", "academicYearId", q1, q2, q3, q4, q5, q6, q7, q8, q9, "totalScore", "riskLevel", "updatedAt"
) VALUES ('rehearsal-phq', 'rehearsal-cleared', 'rehearsal-year', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 'blue', NOW());
INSERT INTO student_identifier_audit_events (
    id, "studentId", "schoolId", "actorUserId", "actorRole", action, "previousMasked", reason
) VALUES ('rehearsal-audit', 'rehearsal-cleared', 'rehearsal-school', 'rehearsal-actor', 'school_admin',
          'CLEARED', 'G*********2345', 'VERIFIED_REMOVAL');
COMMIT;
\endif

-- Compare digests across runs without printing even synthetic student identifiers.
SELECT count(*) AS student_count, md5(string_agg(to_jsonb(s)::text, ',' ORDER BY s.id)) AS student_digest
FROM students AS s;
SELECT count(*) AS phq_count, md5(string_agg(to_jsonb(p)::text, ',' ORDER BY p.id)) AS phq_digest
FROM phq_results AS p;
SELECT count(*) AS audit_count, md5(string_agg(to_jsonb(a)::text, ',' ORDER BY a.id)) AS audit_digest
FROM student_identifier_audit_events AS a;
SELECT count(*) AS student_foreign_keys, md5(string_agg(pg_get_constraintdef(oid), ',' ORDER BY conname)) AS fk_digest
FROM pg_constraint
WHERE contype = 'f' AND (conrelid = 'students'::regclass OR confrelid = 'students'::regclass);
SELECT count(*) AS student_unique_indexes, md5(string_agg(indexdef, ',' ORDER BY indexname)) AS unique_index_digest
FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'students' AND indexdef LIKE 'CREATE UNIQUE INDEX%';
SELECT character_maximum_length
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'nationalId';
SELECT convalidated, pg_get_constraintdef(oid)
FROM pg_constraint WHERE conrelid = 'students'::regclass AND conname = 'students_national_id_format_check';
