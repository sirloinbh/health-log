# Per-day sleep, diet and weight in the report (#436, part 1)

`GET /api/report` now carries what the Dashboard needs for sparklines and a check-level heatmap.

| File                                      | Change                                                                                                                                                                                                                  |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/report.ts`                   | Each `days[]` entry adds `dietLevel`, `sleepLevel` (from `day_checks`) and `weightKg` (from `body_records`); the report adds `calorieGoal`, the goal in force on the period's last day (`null` when none or turned off) |
| `backend/test/report.integration.test.ts` | Day fields and weight are checked; new test for `calorieGoal` across goal changes                                                                                                                                       |

The fields are additive; the frontend reads them in part 2 (`Closes #436`).
