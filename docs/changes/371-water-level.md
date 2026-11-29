# #371 Three-level daily water judgment

- Issue: [#371](https://github.com/sirloinbh/health-log/issues/371)
- Branch: `feat/371-water-level`
- Parent: #367 Judge the day with simple levels instead of numbers

## Purpose

Water was a cup counter (250 ml per tap). It is now judged once per day as Enough, Normal or Little, in the Daily check, with no cups or ml anywhere.

## Changes

- Migration `030_water_level.sql` (renumbered after #375 took 029) adds `day_checks.water_level` (`enough`, `normal`, `little`; NULL = not checked) and rebuilds `day_checks_not_empty` from the current schema.
- **Old data (user decision 2026-11-29):** water cups cannot be mapped to a level, so the migration deletes every `intake_entries` row with kind `water`. Caffeine rows stay. Daily backups run on the server. The kind CHECK on `intake_entries` no longer allows `water`.
- `intake.ts`: the API accepts only `coffee`, `tea`, `energy`, `other_caffeine`; the answer has no `waterMl` or `kinds.water`. `POST /api/intake/:date` with kind `water` is a 400.
- `checks.ts`: `waterLevel` is saved and read; week and month summaries add `water` (`days`, `yes` = enough, `normal`, `little`). The export of daily checks has a `water_level` column.
- Report: caffeine versus sleep (#326) used a water row to know a day was recorded with no caffeine. A day now counts as "none" when its water level was checked and it has no caffeine row; a day with neither is still left out.
- Frontend: "How was your water?" with Not checked, Enough, Normal, Little in the Daily check, its view and the period lines; the intake card is now "Caffeine" only.
- Quick entry: its water counter used the removed API, so `QuickWater` and `waterText` are gone (`quick-entry-text.ts` is deleted, it held only that). The rest of Quick entry is left to #377.
- `docs/openapi.json` is regenerated.

## Verification

See the PR for commands and results. Tests: `checks.test.ts`, `checks.integration.test.ts` (water levels and counts), `intake.integration.test.ts` (water is refused), `migrations.integration.test.ts` (029 deletes water rows and keeps caffeine), `report.integration.test.ts` (none group via water level), `export.integration.test.ts`, `checks.test.tsx`, `intake.test.tsx`, `intake-text.test.ts`, `quick-entry*.test.*`, `daily.test.tsx`, `app.test.tsx`, `save-focus.test.tsx`.

## Limits

- The dashboard bars never showed water, so nothing changed there. Water level is in the daily check summary only.
- Level names are the card's proposed wording.
