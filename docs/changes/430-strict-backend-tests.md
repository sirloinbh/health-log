# #430 Strictest tsconfig: backend tests

Part of #430 (second PR; the first fixed `backend/src`). Fixes what the five strictest flags report in `backend/test`.

## What changed

- `process.env.X` and other index-signature reads in tests use brackets (`noPropertyAccessFromIndexSignature`).
- New test helper `at(list, index)` in `backend/test/helpers.ts` (appended): returns the item or fails the test with a clear message, instead of `list[0]!`.
- Optional properties are no longer passed as `undefined` (`exactOptionalPropertyTypes`): the fetch headers and body in `helpers.ts` and `export.test.ts` are added only when present, and the workout-memo test option accepts `undefined`.
- Tuple tables in `checks.test.ts` and `report.test.ts` are `as const`, so the items are `string`.

Depends on the first PR (`createApp` options accept `undefined`, used by `workout-memo.test.ts`).

## Checks

- `tsc` with the five flags on the command line: no error in `backend/src` or `backend/test`.
- `npm run check`.

## Also fixed: a flaky meals test

`meals.integration.test.ts` ("meal_entries has no slot column and meal_times is gone") looked for the `meal` column in `information_schema.columns` across every schema. `migrations.integration.test.ts` runs in parallel and builds old tables in its own scratch schemas, so the query sometimes counted a column there (`'1' !== '0'`; seen in two local full runs). The query now filters on `table_schema = current_schema()`.
