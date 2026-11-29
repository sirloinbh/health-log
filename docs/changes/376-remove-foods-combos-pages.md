# #376 Remove the Foods and Combos pages

## What changed

- The Foods and Combos menu items and pages are gone, with the add-food dialog, the nutrition-label reader, the MFDS lookup screen and the combo helpers (`frontend/src/foods.tsx`, `combos.tsx`, `food-dialog.tsx`, `food-form.ts`, `food-search.ts`, `mfds*.ts(x)`, `nutrition-label*.ts`, `combo-text.ts` and their tests).
- Backend: `/api/combos` (`combos.ts`) and `GET /api/foods/mfds` (`mfds.ts`) are removed, with the `mfdsServiceKey` option and the unused `FOOD_NTR_SERVICE_KEY` setting (`.env.example`, `compose.yaml`). `docs/openapi.json` is regenerated.
- The top bar search no longer returns foods or combos (their pages are gone); clinic visits, medications, lab results and day notes still work. Its tests use a clinic visit instead.
- Kept on purpose: the `foods` and `meal_combos` tables and the rest of the foods API (`/api/foods`), because the estimate's stored-food lookup (#382) and the add-item suggestions read them. `meal_combos` is left in place and unread; dropping it is a separate decision.
- `fullName` moved to `frontend/src/food-name.ts` (meals still use it); `queryWrapper` in the test helper was unused and is removed.

## Decisions

- Old data is untouched: no rows are deleted, so nothing is lost. Combos can no longer be seen or edited.
- `docs/food-data.md` notes that the on-screen MFDS lookup is gone.

## Verification

See the PR.
