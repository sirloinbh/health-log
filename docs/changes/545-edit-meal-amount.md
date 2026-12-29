# Change the amount and the junk mark of a meal item (#545)

Issue: [#545](https://github.com/sirloinbh/health-log/issues/545)

## Purpose

A recorded item could only have its numbers corrected. A second bowl or a half portion meant deleting the item and adding it again, and the junk food mark could not be corrected at all.

## Changes

- `PATCH /api/meals/:date/entries/:id` also takes `servings` (the limits of the add) and `isJunk`. Neither touches the numbers per serving or the estimate mark, so an item still waiting keeps waiting for its estimate.
- The edit form of an item (`frontend/src/edit-item.tsx`) has the amount stepper and the junk food box. The numbers shown are for the whole item and follow the amount; only what was changed is sent.
- `frontend/src/serving-fields.tsx` and `parseServings` hold the amount and junk fields and the amount check for both the add and the edit form. This also takes the JavaScript total from 255.0 to 254.5 KiB of its 255 KiB budget.
- The buttons are now "Edit <food>" and "Save", because the form changes more than numbers.

## Decisions

- A number typed for the whole item belongs to the amount on the form, so it is divided by the new amount, not the saved one.
- The mark of an item from a stored food can be changed too: it is the item's own copy, and the food keeps its mark.

## Verification

- `backend/test/estimate.integration.test.ts`: amount and mark while waiting, after the estimate, together with typed calories, and refused values.
- `frontend/src/meals.test.tsx`: the form sends the amount, the mark and a number per serving; an amount of zero is explained.
- Real Chrome at 390x844 and 1440x900 against a scratch database with an invented item (2026-12-30).
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.
