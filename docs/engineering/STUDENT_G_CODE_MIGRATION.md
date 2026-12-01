# Student G-Code rollout

## Read-only preflight

An authorized operator runs this query against the intended database using a read-only connection. Record only aggregate counts. An absent group represents zero for that database and snapshot.

```sql
BEGIN READ ONLY;
SELECT
    CASE
        WHEN "nationalId" IS NULL
            THEN 'UNASSIGNED'
        WHEN "nationalId" ~ '^[0-9]{13}$'
            THEN 'NATIONAL_ID'
        WHEN "nationalId" ~ '^G[0-9]{12}$'
            THEN 'G_CODE_VALID'
        WHEN "nationalId" ~ '^G[0-9]{13}$'
            THEN 'G_CODE_LEGACY'
        ELSE 'INVALID'
    END AS identifier_type,
    COUNT(*) AS total
FROM "students"
GROUP BY 1
ORDER BY 1;
COMMIT;
```

## Coordinated release

1. The project owner reported that authorized administrators cleared the remaining legacy identifiers and kept the student records. Rerun the read-only preflight in production immediately before the release and require zero `G_CODE_LEGACY` and `INVALID` rows. If either count is positive, stop and resolve each affected record with authorized staff using the existing audited workflow and authoritative registration information. Keep raw identifiers out of reports and logs.
2. Schedule a maintenance window and take the coordinated backup described in the [deployment runbook](../deployment.md). Pause identifier editing, imports, and other writers, including direct SQL and queued jobs. Drain and stop old application instances before applying the migration chain. The contract takes an `ACCESS EXCLUSIVE` lock on `students`, blocking reads and writes while it rechecks the data, narrows the column, and verifies the final CHECK. Allow time and disk space for a table rewrite and index work. The earlier audit migration can also lock and scan the audit table.
3. Use the direct PostgreSQL connection and run `npm exec -- prisma migrate status --schema prisma/schema.prisma` to identify pending migrations. Run `npm exec -- prisma migrate deploy --schema prisma/schema.prisma` from this release. The chain includes the two expand migrations and `20261201083715_contract_student_g_code_format`. The committed contract narrows `students.nationalId` to `VARCHAR(13)` in this release. Historical audit masks retain support for both G-Code lengths.
4. Deploy the corrected application while public writes remain paused. Smoke test authorized editing and import with an approved test record, including lowercase G normalization, rejection of G+13, omission versus clearing, and masked audit display. Check that the record still has the same `Student.id` and related history. Resume normal workflows once the corrected version serves all requests and smoke tests pass.
5. Verify `prisma migrate status`, then rerun the read-only counts and the schema inspection below. Expect width `13`, a validated `students_national_id_format_check` for 13 digits or G+12, and zero legacy and invalid counts. Compare aggregate student counts with preflight and account for any planned smoke-test changes.

```sql
BEGIN READ ONLY;
SELECT character_maximum_length
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'nationalId';

SELECT convalidated, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.students'::regclass
  AND conname = 'students_national_id_format_check';
COMMIT;
```

## Failed migration and application rollback

If the contract fails, keep the affected workflows paused. Run `prisma migrate status` and inspect the actual schema and the failed migration's `_prisma_migrations` entry, including its error in the restricted operator environment. The contract runs in one transaction and stops before changing data when it finds an incompatible identifier. Previously committed migrations remain applied. If the failed contract is recorded and its changes are confirmed rolled back, resolve the operational cause and rerun the preflight. An authorized operator can then run `npm exec -- prisma migrate resolve --rolled-back 20261201083715_contract_student_g_code_format --schema prisma/schema.prisma` and retry `migrate deploy`. If the schema state differs from the expected rollback, investigate before using `migrate resolve`. [Prisma migration recovery](https://www.prisma.io/docs/orm/prisma-migrate/workflows/patching-and-hotfixing#failed-migration)

Keep the strict schema during application rollback. Use an application build that handles G+12 and understands the strict write contract. If only a legacy-only build is available, keep affected workflows paused while preparing a compatible application fix. Any change to the database contract requires a reviewed forward migration that preserves all recorded identifiers and relationships.

## Identifier privacy

In free text, the redactor masks conventional 13-digit identifiers and current and historical G-Codes. It fully hides G followed by 11 digits, G followed by more than 13 digits, and digit-only candidates longer than 13 digits. It recognizes lowercase and supported separators. Digits joined only by whitespace or hyphens can form one candidate. Shorter values stay visible in ordinary text so short student codes, academic years and row numbers remain useful. Where an input is known to be an identifier field, diagnostics omit the rejected value regardless of length and masking hides malformed values in full.

## Disposable rehearsal

Use the [isolated PostgreSQL lifecycle](GITHUB_ACTIONS_INTEGRATION_CI.md#disposable-postgresql). The [synthetic rehearsal fixture](../../tests/migrations/student-g-code-rehearsal.sql) seeds a student, a PHQ-A result and a historical audit event, and emits aggregate snapshots for comparing state across a migration. Use `psql -X -v ON_ERROR_STOP=1` and set `seed=on` to insert the fixture or `seed=off` to inspect it.

- Use `krunangfah_gcode_clean` at the baseline migration history with `legacy=off`. Compare snapshots before and after `prisma migrate deploy` for this release. Expect the same rows, foreign keys and unique indexes, and the final width and CHECK. Persist a new masked audit event and verify that raw audit values are rejected.
- Use `krunangfah_gcode_legacy` at the pre-contract migration history with `legacy=on`. Attempt `prisma migrate deploy` with this release. Expect failure and identical fixture, schema and constraint snapshots. Inspect `prisma migrate status` before an authorized recovery.
- On a fresh disposable database, replay the complete history, run `prisma migrate status` and `prisma migrate diff --from-url <disposable-url> --to-schema-datamodel prisma/schema.prisma --exit-code`. Run PostgreSQL integration tests using the restricted runner. The SQL assertions also verify CHECK behavior that Prisma's datamodel does not represent.

The rehearsal on PostgreSQL 16.15 preserved student, PHQ-A, historical audit, foreign key and unique index snapshots on the clean upgrade. With a synthetic legacy value, Prisma returned `P3018` with the contract guard message and left the pre-contract snapshot intact. An immediate retry returned `P3009`. After explicitly reconciling the synthetic fixture and marking the failure rolled back, deployment succeeded. The fresh replay applied all 39 migrations and Prisma reported no schema diff.
