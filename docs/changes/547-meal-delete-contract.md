# Publish what the meal routes really answer (#547)

Issue: [#547](https://github.com/sirloinbh/health-log/issues/547)

## Purpose

The published API document said that deleting a meal item answers 204 with no content. It answers 200 with the recalculated day, and the meal card relies on it.

## Changes

- `backend/src/openapi.ts`, `docs/openapi.json`: the delete is documented as 200. The four routes of a meal day (read, add, change, delete) now describe their answer, `MealDay`.
- `backend/src/meals.ts`: the `mealDay` schema.
- `backend/test/meals.integration.test.ts`: every answer of a meal day route in the file is checked against the document, so the two cannot drift apart again.

The routes behave as before.

## Verification

- `backend/test/meals.integration.test.ts` and `backend/test/openapi.test.ts` against a scratch database (2026-12-30).
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.
