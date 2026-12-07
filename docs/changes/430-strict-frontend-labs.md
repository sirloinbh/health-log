# #430 Strictest tsconfig: frontend lab files

Part of #430. The lab files were left until lane-2 merged #482. This fixes what the five strictest flags report in them.

## What changed

- `lab-trend-card.tsx`: the last point of a trend is read with `.at(-1)`; with no point, the chart title has no unit and the table shows "No results for this test." (it already did for an empty list).
- `lab-trend-card.test.tsx`, `lab-trend.test.ts`, `labs.test.tsx`: indexed reads use the `at(list, index)` test helper from the earlier frontend PR.

## Left for later

`meals.test.tsx` (after lane-1's #484), then the flag flip for the frontend.

## Checks

- `tsc` with the five flags: errors remain only in `meals.test.tsx`.
- `npm run check`.
