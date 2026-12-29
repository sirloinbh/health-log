# Restore a backup when a food exists under another id (#539)

Issue: [#539](https://github.com/sirloinbh/health-log/issues/539)

## Purpose

Foods are unique by name and brand, but the restore wrote them by id only. A rebuilt or local database that had recorded a few meals held the same foods under other ids, so the restore of a valid backup was refused with "two rows have the same key", and nothing in the app could clear it.

## Changes

- `backend/src/backup.ts`: the restore matches each food of the file by name and brand and uses the id that food has in this database. A food the database does not have keeps its id when that is free, and gets a new one when another food holds it. Every column that refers to `foods` (read from the database, today in `meal_entries` and `meal_combo_items`) is rewritten to the new id before the insert.
- An id that exists here with a different food no longer overwrites that food. Before, a restore could rename a food that other meals point at.
- A meal or combo item whose food is not in the file is refused with the table and column. Before, it could silently point at whatever food held that id.

## Verification

- `backend/test/backup.integration.test.ts`: a new test restores into a database whose foods have other ids, twice, and checks the food behind each meal and combo item, that the food the file does not know is untouched, and that duplicate foods and a missing food are refused. It failed before the fix with the message of the issue. The existing round trip passes unchanged.
- Run against a scratch local PostgreSQL 17 with invented data only. The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- A food that was renamed after the backup comes back as a second food under its old name.
- Id mapping for a restore by several users is #523.
