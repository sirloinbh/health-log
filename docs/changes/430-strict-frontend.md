# #430 Strictest tsconfig: frontend (part 1)

Part of #430. Fixes what the five strictest flags report in `frontend`, except the files other lanes still own: the meal files (#434, lane-1), the lab files (#437, lane-2) and `shared/contract.ts` (fixed in the backend source PR).

## What changed

- New test helper `frontend/src/test/at.ts`: `at(list, index)` returns the item or fails the test with a clear message, instead of `list[0]!` or an unchecked index. Used where tests index fetch calls, replies and mock results.
- Index-signature reads use brackets (`app.test.tsx`, `test/main-menu.ts`).
- `body-change.ts` returns no change when the first or last measurement is missing (it already needed two).
- `lib/query-writes.ts` reads the date out of the path with `?.[1]` instead of assuming a match group.
- Optional props accept `undefined` where callers pass `undefined` on purpose: `onCancel` in `body.tsx` and `checks.tsx`, `visitDate` in `medication-dialog.tsx`.
- `visits.test.tsx` builds its edited row from `at(list, 20)`.

## Left for later PRs

`meals.test.tsx`, `lab-trend-card.tsx` (+ test), `lab-trend.test.ts`, `labs.test.tsx`, then the registry change in project-standards.

## Checks

- `tsc` with the five flags on the command line: errors remain only in the files above and `shared/contract.ts`.
- `npm run check`.
