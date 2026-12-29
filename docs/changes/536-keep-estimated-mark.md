# Keep AI-estimated meal numbers marked as estimated (#536)

Issue: [#536](https://github.com/sirloinbh/health-log/issues/536)

## Purpose

An estimate must be shown as an estimate wherever its numbers appear. Two paths dropped the mark: adding an estimated food by its id, and correcting one other nutrient of an estimated item.

## Changes

- `backend/src/meals.ts`, add by `foodId`: a food with `source_type = 'estimate'` gives an item marked `estimated`.
- `backend/src/meals.ts`, PATCH: an `estimated` item becomes `manual` only when its calories are typed. The mark on the screen stands next to the calories. An item still waiting for its estimate becomes `manual` with any number, as before, so a late estimate cannot overwrite what was typed.
- `docs/food-data.md` states both rules.

## Verification

- `backend/test/estimate.integration.test.ts`: new tests for an estimated and a manual food added by id, sodium-only and calorie corrections, and sodium typed while the estimate is on its way. Run on a scratch local PostgreSQL 17 with invented data.
- The screen code did not change. The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- Items recorded before this change keep the mark they have.
- After the calories are typed, the other nutrients may still be estimates; the item has one mark for all of them.
