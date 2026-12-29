# Remove the unused food routes that change the shared catalog (#531)

Issue: [#531](https://github.com/sirloinbh/health-log/issues/531)

## Purpose

Stored foods are shared by every account, and their numbers are copied into meal records. Three routes had no caller since the Foods page was removed (#376), and two of them let any allowed account rewrite a food.

## Changes

- `GET /api/foods/recent`, `POST /api/foods` and `PUT /api/foods/:id` are gone, with their input rules, helpers and API document entries. The search, `GET /api/foods`, stays.
- Tests that added foods through the API now store them with `insertFood` in `backend/test/helpers.ts`. Tests that covered only the removed routes and their input rules are gone; the database's own rules (unique name and brand, no negative numbers, a source needs an address and a date) are still tested.
- `docs/food-data.md`: a wrong stored value, an estimate included, is corrected with a migration.

## Limits

- No screen could correct a stored estimate before this change either. A meal item's own numbers can still be corrected on the meal card.

## Verification

- `backend/test/foods.test.ts`: the three routes answer 404 and reach no database.
- The backend test files that were changed, against a scratch database, and `daily.test.tsx` and `goals.test.tsx` (2026-12-30).
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.
