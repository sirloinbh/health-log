# #382 Estimate calories and nutrients for each daily food item

## What changed

- A typed item with no calories now gets numbers (calories, carbs, protein, fat, sugars, sodium), in this order: a stored `foods` row with the same name (no case, no spaces; also "brand name" and the Korean `search_alias`), then a Claude estimate of one typical Korean serving, then "No estimate". The rule is in [food-data.md](../food-data.md).
- The match runs inside the add, so a known food shows its numbers in the answer. The Claude call runs after the item is saved and does not delay the answer. The estimate is saved to `foods` with `source_type = 'estimate'` (a serving of `1 serving`), so the same name matches next time with no call.
- Migration `030_meal_estimate.sql` adds `meal_entries.estimate_status` (`pending`, `estimated`, `failed`, `manual`; empty for older items and stored foods). A `pending` item older than 3 minutes is read as `failed`, so a restart cannot leave "estimating" on screen for ever.
- `PATCH /api/meals/:date/entries/:id` sets the numbers by hand (per serving; `null` clears one) and marks the item `manual`; an estimate that finishes later never overwrites it.
- The "What I ate" card shows "Estimating…" (and reads the day again every 2.5 seconds while any item waits), then "≈ 450kcal (estimated)" with the other known nutrients, or "No estimate". A pencil button opens a form for the numbers of the whole item. The totals say they are approximate when any item is estimated.
- New `backend/src/claude-call.ts` (the Claude client on `@anthropic-ai/sdk` 0.132.1, model `claude-haiku-5-5`, 30 s timeout) and `backend/src/estimate.ts` (match, store, mark failed). `createApp` takes an `estimator` option, so tests mock the call; `server.ts` passes the real one.
- The calorie and protein goals and the reports already add up `meal_entries`, so they judge the estimated totals with no change. Items with no estimate count as unknown, as before.
- The SDK was added with `npm install --ignore-scripts --save-exact @anthropic-ai/sdk@0.132.1 -w backend` (approved by the user on #382, 2026-11-29), the version study-log already uses.

## Decisions

- The numbers on an item are per serving, like every meal row; the hand-edit form shows and takes numbers for the whole item and divides by the servings (rounded to 2 decimals).
- A food typed with calories (the older API path) is `manual` and is never estimated.
- Without `ANTHROPIC_API_KEY` the app works and shows "No estimate" (the user's decision on #382).

## User step

- The server needs `ANTHROPIC_API_KEY` for health-log. The deploy script only pulls it for apps with `features.claude` in the central registry (`deploy/remote-deploy.sh`, a managed file), so enabling it is a central change plus the key in SSM. Until then every typed food with no stored match shows "No estimate".

## Tests

- `backend/test/claude-call.test.ts`: reply parsing and rounding, the food sent as data, a failing call, no key.
- `backend/test/estimate.integration.test.ts`: no match then estimate and totals; the estimate saved to `foods` so the same name on another day makes no second call; a stored food match with servings; a failing call keeps the item with "no estimate"; no estimator; a hand edit beating a late estimate; edit validation; typed calories are manual.
- `frontend/src/meals.test.tsx`: estimated, failed, manual and waiting items, the polling that stops, and the hand edit sent per serving.

## Verification

See the PR for the commands and results.
