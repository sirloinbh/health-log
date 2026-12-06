# Full JSON backup and restore (#429)

Settings has a new "Backup and restore" card next to "Download my records". It downloads one JSON file with every table and restores the database from such a file.

## How it works

- `GET /api/backup` returns `{ app, schemaVersion, exportedAt, tables }`. The table list is read from the database (every base table of the current schema except `schema_migrations`), so a table a later migration adds is in the backup without a code change. Rows come from `to_jsonb`, read in one repeatable-read snapshot. The file is sent `no-store`.
- `POST /api/backup/restore` validates the file with Zod, then in one transaction truncates every table and inserts the rows (`jsonb_populate_recordset`, parents first by foreign key order) and moves the identity sequences past the largest restored id. A file that fails anywhere changes nothing.
- Refusals name the place: `tables.nope: unknown table`, `tables.body_records.0.bogus: unknown column`, `tables.foods: missing`, `tables.body_records.record_date: a value is required`, a backup from another `schemaVersion`. Database text and row values are never echoed.
- The restore body limit is 8 MB (`backup.ts`); the app-wide 256 kb parser skips `/api/backup/restore`.
- The card uses the managed `BackupSection`. Its confirmation dialog also asks the person to type `RESTORE`; without it nothing is sent. After a restore every cached query is refetched.

## Limits

- A backup restores only into the same schema version (the newest applied migration); restore the file before migrating forward, not after.
- The web container's nginx allows 1 MB request bodies on `/api/` (`apiBodyMb` in the central registry). A larger backup needs that setting raised centrally.

| File                                      | Change                                                 |
| ----------------------------------------- | ------------------------------------------------------ |
| `backend/src/backup.ts`                   | Backup, restore and the router                         |
| `backend/src/app.ts`, `openapi.ts`        | Route mount, body parser skip, operation table entries |
| `backend/test/backup.integration.test.ts` | Round trip, table coverage, refusals, large body       |
| `frontend/src/backup.tsx` (+ test)        | The Backup card                                        |
| `frontend/src/app.tsx`, `pages.tsx`       | The card in Settings, one lazy export                  |
| `docs/openapi.json`                       | Regenerated                                            |

## Tests

The integration test works in two throwaway schemas of the test database, because a restore empties every table. "Every table is seeded or listed as empty on purpose" fails when a migration adds a table, until the seed or the list is updated.
