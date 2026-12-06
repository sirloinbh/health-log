# Lab trend uses the kit LineChart (#466)

The lab trend card (#331) drew its chart as hand-built SVG: dots spread by date, a shaded band for the latest reference range and red dots for out-of-range results. It now uses the kit `LineChart` from design-system 1.3.0, which has a range `band`, per-point status colours with a note, a fitted axis (`min`, `max`) and a tooltip.

| File                                   | Change                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/lab-trend.ts`            | `chartOf` now returns the kit input (`data`, `band`, `min`, `max`); out-of-range results get `status: 'destructive'` and a note |
| `frontend/src/lab-trend-card.tsx`      | `TrendChart` renders `LineChart`; the results table with Change and Range stays as it was                                       |
| `frontend/src/lab-trend.test.ts`       | Tests for the chart data: statuses, band, axis, a single result and no range                                                    |
| `frontend/src/lab-trend-card.test.tsx` | The chart is a figure; the results table is found by its name because the chart has its own table for screen readers            |

The results are now evenly spaced by order, not by distance in days (the kit chart has a category axis). The table still shows the dates.

## Tests

`npm run test -w frontend -- src/lab-trend.test.ts src/lab-trend-card.test.tsx src/labs.test.tsx`: 21 passed. Lint, format and typecheck pass. Full check and e2e run in CI.
