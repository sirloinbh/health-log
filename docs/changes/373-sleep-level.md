# #373 Sleep as one three-level judgment

- Issue: [#373](https://github.com/sirloinbh/health-log/issues/373)
- Branch: `feat/373-sleep-levels`
- Parent: #82 Record sleep (stays open because of #28)

## Purpose

Sleep was a card with bed and wake times, hours and stages, a Garmin `source`, a sleep-hours goal, and a yes/no "Slept well" check. The Daily check now judges sleep once a day: Slept well, Normal or Slept little. NULL means not checked and is never read as a bad night.

## Changes

- Migration `036_sleep_level.sql` (033 to 035 are #374, #378 and #380 on main) adds `day_checks.sleep_level` (`good`, `normal`, `short`) and rebuilds `day_checks_not_empty`.
- **Old data (user decisions 2026-11-29, option A for the hours):**
  - `sleep_good` true -> `good`, false -> `short`; unchecked stays NULL. The old `sleep_good` column stays as unused legacy (as `diet_kept` did), because earlier migrations name it and CI replays every migration on one database;
  - `sleep_records` (bed and wake times, hours, stages, score) is **dropped without conversion**: hours do not map to a judgment without inventing thresholds. Daily backups on the server hold the old rows;
  - the sleep-hours goal rows are deleted and `goals_item_check` / `goals_target_range` no longer allow `sleep`.
- **Garmin `source` handling:** the `source` column lived on `sleep_records` and goes with it, so nothing reads or writes it any more. #28 (Garmin sleep import) stays held and untouched; whoever picks it up must decide to close it or re-scope it to a level (for example Garmin's sleep score mapped to the three levels), writing to `day_checks.sleep_level`.
- Replay safety: migration 003 recreates `sleep_records` on the second pass and 036 drops it again.
- Removed `sleep.ts` (`/api/sleep` routes and OpenAPI entries), the export `sleep` file, `SleepCard`, `sleep-time.ts`, the `judgeSleep` goal and its UI (`GoalsSettings`, goal text), and the sleep chart and average on the report.
- `checks.ts`: `sleepLevel` is saved and read; week and month summaries return `sleep` as `{ days, yes (good), normal, short }`. The checks export column is `sleep_level`.
- Report: "Slept well" share replaces "Sleep good"; the drinking and caffeine comparisons count the next day's level per group (`good`, `normal`, `short`) instead of averaging hours; the next-day condition split "Short sleep" means level `short`. `minutesText` is gone.
- Daily check UI: a three-button group "How was your sleep?"; the saved view and the period lines show the levels.
- `docs/openapi.json` is regenerated.

## Verification

See the PR for commands and results. Tests: backend `checks`, `goals`, `report`, `export`, `migrations` (034 conversion, drop and goal CHECK) and the removal of the sleep routes in `dates`, `rate-limit` and `export` tests; frontend `checks`, `goals`, `goal-text`, `report`, `report-text`, `daily`, `export`, `save-focus` and `app` tests.

## Limits

- Old sleep hours are not kept in the app; only the backups hold them.
- The level describes the night before the day it is checked on.
