# #375 Record the day's food as one free-text list

## What changed

- The Daily record's meal card is now the "What I ate" card: a text field (Enter or Add), an optional amount (default 1 serving), a "Junk food" mark, the day's items with delete buttons, and the last few distinct items as one-tap suggestions. There is no breakfast, lunch, dinner or snack choice any more.
- Migration `029_day_food_list.sql` drops `meal_entries.meal` (and its CHECK) and drops `meal_times` (the slot times of #327). Existing rows stay as items on their days with their nutrients; the slot and the slot times are lost on purpose.
- API (`backend/src/meals.ts`, `docs/openapi.json`):
  - `POST /api/meals/:date` no longer takes `meal`; a typed item needs only `name` and `servings` (`calories` is optional now and stays empty until the estimate card, #382). A stored `foodId` still works.
  - `GET /api/meals/:date` and every change answer without `meal` on items and without `times`.
  - New `GET /api/meals/recent`: the last 8 different item names (case-insensitive), newest first, for the suggestions and Quick entry.
  - Removed: `PUT /api/meals/:date/times/:meal`, `POST /api/meals/:date/copy` and `POST /api/meals/:date/combos/:id` (all need a slot). Idempotent adds (`meal_request_keys`) are unchanged.
- The AI tool `list_meals` keeps its name and returns items without slots.
- JSON/CSV export: the `meals` file loses the `meal` and `eaten_time` columns and is ordered by date, then id.
- Quick entry (`/quick`) follows the new list: its recent items come from `GET /api/meals/recent`, one tap adds one serving, and the meal picker and the time-of-day meal rule are gone. The text field and the water button change in #377.
- The last-meal goal has no times to judge, so it reports "none" with no meal times until #374 removes it.
- Frontend code only the old card used is deleted: `add-entry.tsx`, `use-add-entry.ts`, `meal-entry.ts`, `food-choices.tsx` (its `JunkBadge` moved to `junk-badge.tsx`).

## Decisions

- The card's tasks say "keep `name`, `servings`, `food_id`, and the nutrient columns" and to keep the junk mark counted by the reports, so the "Junk food" checkbox stays on the add form.
- Suggestions use a new endpoint instead of the food library, because typed items have no `food_id`.
- The combo page still exists until #376, but it can no longer record a combo into a day (that needed a slot).

## Tests

- `backend/test/meals.test.ts`, `meals.integration.test.ts`: validation without a slot, a name-only item, recent items, the migration result (no `meal` column, no `meal_times`).
- Backend tests that posted a `meal` or inserted one were updated; the copy, combo-recording and slot-time tests were removed with their routes.
- `frontend/src/meals.test.tsx` was rewritten for the new card; `quick-entry.test.tsx`, `daily.test.tsx` and `save-focus.test.tsx` follow it.

## Verification

See the PR for the commands and results.

## Limits

- Calories of a typed item stay empty (counted as unknown in the totals) until #382.
