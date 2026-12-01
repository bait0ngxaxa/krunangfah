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

## Expand and deploy

Production counts are unverified. Apply both committed expand migrations with `npm exec -- prisma migrate deploy --schema prisma/schema.prisma` before deploying the corrected application. `VARCHAR(14)` and the unique indexes remain in place. The replacement CHECKs scan `students` and `student_identifier_audit_events` under table locks. The audit constraint accepts both mask lengths and still rejects raw values. Schedule the migration in a low-traffic window based on staging rehearsal and the size of both production tables. Investigate any unexpected `INVALID` count before migrating.

The transitional CHECK permits both G-Code lengths. Pause identifier editing and student imports during application cutover until old instances and queued work have drained. Old instances still accept legacy assignments, can reject corrected imports, and may display corrected values incorrectly. Reopen these workflows after the corrected release is serving all requests.

The student import, School Admin identifier editor, and System Admin edit action are the application paths that assign identifiers. The other student mutation paths change unrelated fields. Raw SQL, older application versions, and privileged bulk loaders can bypass application validation during expand. Restrict those writers to authorized operations and require the same strict format for new assignments. Watch aggregate legacy counts through cutover and reconciliation.

## Reconcile

An authorized operator identifies affected records in a restricted environment. Verify the externally issued identifier against authoritative registration information and correct the existing student through the authorized identifier editor. Format alone provides no evidence of official issuance, ownership, nationality, or citizenship. Keep identifiers out of tickets, logs, and migration reports. Resolve uniqueness conflicts with authorized staff before retrying. The correction updates the external identifier on the same `Student.id`, and the editor records the change through the existing audit workflow. Retry any conflicting import after the verified correction.

## Gate contract

After reconciliation, rerun preflight and confirm `G_CODE_LEGACY` and `INVALID` are zero. Confirm all writers enforce the corrected format. In a separately reviewed change, copy [the contract SQL](sql/student-g-code-contract.sql) to a new timestamped Prisma migration and change `Student.nationalId` to `@db.VarChar(13)`. Assemble those changes together and run migration history checks, Prisma client generation, and a disposable PostgreSQL rehearsal before scheduling the release. The contract SQL takes an exclusive lock, rechecks the data under that lock, and aborts without applying DDL if incompatible values exist. Size the maintenance window for a table rewrite and index rebuild. Keep historical masking support after contract.

Keep the expanded database schema during application rollback. If corrected values have been saved, use a compatible release or suspend affected workflows until a compatible build is available. Restoring the original legacy-only CHECK can reject existing corrected values. A database reversal after contract would require a reviewed forward expansion that preserves every identifier and relationship.

## Disposable rehearsal

Use the [isolated PostgreSQL lifecycle](GITHUB_ACTIONS_INTEGRATION_CI.md#disposable-postgresql). First deploy the baseline migration history, insert a synthetic legacy record, then deploy this branch's migration history. Check that the existing identifier is byte-for-byte equal and the same row still permits an unrelated update. Run `npm run test:integration -- student-identifier import-students-concurrency` using the limited test runner. For contract rehearsal, clone the disposable database and apply the gated SQL with `psql -X -v ON_ERROR_STOP=1` as the provisioning role. Confirm the first attempt fails while a legacy value exists and preserves the schema and data. Reconcile the synthetic fixture explicitly and apply the SQL again. Check the new column width, accepted formats, rejection of legacy and malformed formats, uniqueness, and the original student and school relationship.

This rehearsal ran on PostgreSQL 16.15. The pre-expand legacy fixture survived unchanged and remained editable. The contract blocked the first attempt without changing the row or column width. After synthetic reconciliation the contract succeeded, preserved the student-to-school association and global uniqueness, accepted G+12, conventional 13-digit IDs and null, and rejected legacy and malformed values. This evidence comes from a disposable database.
