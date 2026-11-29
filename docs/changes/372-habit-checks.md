# #372 Smoked, drank alcohol and lots of sugar as yes/no checks

- Issue: [#372](https://github.com/sirloinbh/health-log/issues/372)
- Branch: `feat/372-habit-levels`
- Parent: #367 Judge the day with simple levels instead of numbers

## Purpose

Alcohol, tobacco and junk food were a drink list, a cigarette count and a junk-food mark on meals. The Daily check now asks three yes/no questions: Smoked, Drank alcohol, Lots of sugar. NULL means not checked and is never read as a no.

## Changes

- Migration `032_habit_checks.sql` (renumbered after #382 took 031) adds `day_checks.smoked`, `drank` and `much_sugar` and rebuilds `day_checks_not_empty`.
- **Old data (user decision 2026-11-29, converted before the tables are dropped):**
  - any drink row -> `drank = true`; drinking recorded with no drink -> `drank = false`; not recorded -> NULL;
  - cigarettes > 0 -> `smoked = true`; cigarettes = 0 -> `smoked = false`; not recorded -> NULL;
  - rows are upserted into `day_checks`, so a day that already had a daily check keeps its other answers;
  - `habit_drinks` and `habit_days` are then dropped. The `false` mappings keep the sober-day history for the goal.
  - `much_sugar` has no old data. The `is_junk` columns on foods and meals stay in the schema, unused by this feature.
- CI applies every migration twice on one database (`.standards/ci-migrate.sh`). Migration 008 recreates the empty habit tables on the second pass and 032 drops them again, so replay still works.
- Removed `habits.ts`, its routes (`/api/habits`), the export `habits` file, `HabitsCard`, and the drink and cigarette text. `habit-text.ts` keeps only `spanText` because `meals.tsx` (not owned by this lane) imports it.
- `checks.ts`: three booleans saved and read; week and month summaries add `smoked`, `drank` and `sugar` (`days`, `yes`). The checks export has `smoked`, `drank` and `much_sugar` columns.
- Sober-days goal: a sober day is a day checked "did not drink"; `recordedDays` counts days where the drink check was answered, so an unchecked day is neither sober nor a drinking day.
- Change report: "Days with drinking" and a new "Days with smoking" (share of checked days; the cigarette average is gone); sleep after drinking, and the next-day condition by drinking and by "a lot of sugar" (replacing junk food) read the checks.
- Daily check UI: three Yes/No groups; the period lines show the counts.
- `docs/openapi.json` is regenerated.

## Verification

See the PR for commands and results. Tests: `checks.test.ts`, `checks.integration.test.ts`, `goals.integration.test.ts`, `report.integration.test.ts`, `export.integration.test.ts`, `migrations.integration.test.ts` (032 conversion and table drop), plus the frontend `checks`, `report`, `daily`, `goals`, `export`, `save-focus` and `app` tests.

## Limits

- The meal-day junk counts and the junk-food mark in `meals.ts`, `foods.ts` and `meals.tsx` are lane-2 files; they are untouched and no longer feed anything in the report. Removing them belongs to the meal cards.
- Cigarette counts and drink kinds and amounts are gone by decision; only yes/no remains.
