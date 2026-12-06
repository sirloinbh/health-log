# #435 Day completeness checklist and streak

- New `GET /api/day-summary/:date` (`backend/src/day-summary.ts`, mounted in `app.ts`, described in `openapi.ts` / `docs/openapi.json`): which of meals, body, the daily check and sleep a day has, `done` of `total` (4), and `streak`. It answers yes/no and counts only.
- Rules (set here, not by the issue): sleep is the day's `sleep_level`; the daily check is any other answer in `day_checks`; meals is any meal entry; body is a body record. A day is complete when all four exist. The streak counts complete days in a row ending on the day shown, or on the day before while the day shown is not complete yet, so a day still being filled in does not break it.
- New `frontend/src/daily-summary.tsx`: the managed `SetupChecklist` (text status plus a progress bar) with a "Go to card" button per step, the managed `Streak`, and the managed `SuccessCheckmark` when all four are in. It reads again after any successful save under `/api/meals`, `/api/body` or `/api/checks` (React Query mutation cache), so it follows the cards without a reload. Reduced motion is handled by the managed components; the text summary carries the meaning.
- `daily.tsx`: the summary above the cards, and three small wrappers (`CardAnchor`, ids in `daily-card-ids.ts`) around the meal, body and check cards so the buttons can scroll to and focus them. The cards' own code is untouched.
- Not done: a progress ring. The design system has no ring component yet, so the checklist's progress bar is used; no local ring was built.
- design-system#123 and #125 are done (their components are synced on main).

## Tests

- `backend/test/day-summary.integration.test.ts` (each kind, the streak against stored records for the same dates, a bad date, the documented response shape).
- `frontend/src/daily-summary.test.tsx` (checklist text, streak, success mark, go-to-card focus, refresh after a save, no refresh for other saves, error).

## Checks

- `npm run check` passes against a throwaway test DB; `npm run knip` reports nothing for these files.
- Browser check on the local app at 390×844 (checklist, then streak card below; no sideways scroll) and 1440×900 (checklist and streak side by side). Saving a weight in the Body card moved the summary from 0 to 1 of 4 without a reload, and "Go to card" put focus on the card.
- Not checked: the visual baselines in `e2e/` (lane-4 owns them), and a real phone.
