# Use the shared CSV helper (#517)

## What changed

- The CSV export escapes cells with `csvCell` from `backend/src/standard/files.ts`. A plain negative number that the database sends as text is still left unmarked.
- The app takes no files on the server, so there is no upload to check.

## Tests

`backend/test/export.test.ts` covers the formula guard and the number cells.
