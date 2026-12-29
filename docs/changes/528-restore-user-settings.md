# Restore a backup that holds saved settings (#528)

Issue: [#528](https://github.com/sirloinbh/health-log/issues/528)

## Purpose

A backup taken after the user saved settings could not be restored. `POST /api/backup/restore` answered 400 `tables.user_settings.user_id: a value is required` and changed nothing. The backup leaves `user_id` out of every row, the restore left the column to its default, and `user_settings` (migration 039) has no default.

## Changes

- `backend/src/backup.ts`: `insertRows` writes `user_id` itself, as the signed-in user, for every table that has the column. A `user_id` in the file is still ignored.
- No migration. A new migration would change the schema version, and the restore refuses a file from another version, so every earlier backup would stop working. Backups already taken at the current schema, with a `user_settings` row, now restore.
- `backend/test/backup.integration.test.ts`: the seed has a `user_settings` row, the table is no longer listed as empty, and the round trip checks the owner of the restored row.

## Verification

- `backend/test/backup.integration.test.ts` on a temporary PostgreSQL 17: 6 passed, 0 skipped with the fix. With the old `backup.ts` and the new test, 3 of 6 failed (the restores).
- `backend/test/user-scope.integration.test.ts`: 1 passed.
- One-off check, not kept as a test: with a database role that row-level security applies to, a signed-in user backed up and restored their `user_settings` row (200). A `user_id` of another user in the file was ignored, and the other user's row stayed as it was.
- ESLint and Prettier on the changed files, and the backend typecheck: passed.
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- The kept round-trip test connects as a superuser, so row-level security does not apply in it. A restore empties the shared tables, so it is not added to the row-level security test, which shares its schema with test files that run in parallel.
