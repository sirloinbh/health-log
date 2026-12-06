# Dashboard with KPI cards, a shared bar chart and a sleep heatmap (#436, part 2)

The Dashboard (`report.tsx`) uses the synced design-system components; it reads the per-day fields added in part 1 (PR #478).

| File                           | Change                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/report.tsx`      | Stats are `KpiCard`s with a change line (arrow and word, not colour alone); calories and sleep have sparklines; a new Weight card (latest weight, change since the first weighing, sparkline); calories are the shared `BarChart` with the goal as a range band and a table; month and 12 weeks add a sleep `Heatmap` |
| `frontend/src/daily-bars.tsx`  | Removed; the shared chart has a text alternative (a table, always for screen readers, open on request)                                                                                                                                                                                                                |
| `frontend/src/report-text.ts`  | Report type gets the day fields and `calorieGoal`; `sleepScore` maps a sleep check to 1 to 3                                                                                                                                                                                                                          |
| `frontend/src/report.test.tsx` | Fixtures, KPI, chart table, goal band and heatmap tests; the old tooltip-placement test went with the hand-drawn bars                                                                                                                                                                                                 |

## Notes

- The managed `BarChart` has a `band` but no goal line. The calorie goal is "at most", so the band from 0 to the goal reads as the allowed range. A real goal line would need a prop in the managed chart (central change); the bullet chart for the day goal is not used here.
- The heatmap shows sleep checks (0 not checked, 1 slept little, 2 normal, 3 slept well) with a legend in words. The week view has no heatmap (7 squares add nothing).
- `?period=` stays in the URL as before.
