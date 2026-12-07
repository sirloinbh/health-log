# #430 Strictest tsconfig: frontend lab files

Part of #430. The lab files were left until lane-2 merged #482. This fixes what the five strictest flags report in them.

## What changed

- `lab-trend-card.tsx`: the last point of a trend is read with `.at(-1)`; with no point, the chart title has no unit and the table shows "No results for this test." (it already did for an empty list).
- `lab-trend-card.test.tsx`, `lab-trend.test.ts`, `labs.test.tsx`, `meals.test.tsx`: indexed reads use the `at(list, index)` test helper from the earlier frontend PR.

## Left for later

Nothing in `frontend` reports an error any more; `meals.test.tsx` was fixed here too after lane-1 merged #434. The frontend flag flip waits for design-system#250.

## Checks

- `tsc` with the five flags: no errors in `frontend`.
- `npm run check`.
