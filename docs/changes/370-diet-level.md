# #370 Three-level daily diet judgment

- Issue: [#370](https://github.com/sirloinbh/health-log/issues/370)
- Branch: `feat/370-diet-level`
- Parent: #367 Judge the day with simple levels instead of numbers

## Purpose

The Daily check asked "Did you keep your diet?" as yes/no. The day is now judged in three levels: Kept, Normal, Overate. Not per meal and not by calories.

## Changes

- Migration `028_diet_level.sql` adds `day_checks.diet_level`, converts the old values and stops using `diet_kept` (boolean) (`kept`, `normal`, `overate`; NULL = not checked) and rebuilds the `day_checks_not_empty` CHECK from the current schema (diet_level, sleep_good, memo, mood, energy, stress).
- **Old data (user decision 2026-11-29):** `true` becomes `kept` and `false` becomes `overate`. No old row can be `normal`. An unchecked row stays NULL. The old column is kept but unused (see Limits).
- `backend/src/checks.ts`: the `dietLevel` field is validated as the three words or null. Week and month summaries count `days`, `yes` (kept), `normal` and `overate`; an unchecked day is not counted.
- `report.ts`, `goals.ts`, `export.ts` read `diet_level`. The checks CSV column is now `diet_level` (kept, normal, overate).
- `docs/openapi.json` is regenerated.
- Frontend: `ChecksCard` shows "How was your diet?" with Not checked, Kept, Normal, Overate; the view and the goals page ("Manual check") show the word; the period lines read "Kept 2, Normal 1, Overate 1 of 4 days"; the change report's "Diet kept" tile also lists the normal and overate counts.

## Verification

See the PR for the commands and results. Tests added or changed: `checks.test.ts` (validation), `checks.integration.test.ts`, `report.integration.test.ts`, `goals.integration.test.ts`, `export.integration.test.ts`, `migrations.integration.test.ts` (the old-row mapping), `checks.test.tsx`, `goals.test.tsx`, `report.test.tsx`.

## Limits

- `daily-bars.tsx` did not count `diet_kept`, so it is unchanged.
- The "Diet kept" share on the report keeps its meaning (kept days of checked days).
- The export column name changed; old exports keep `diet_kept`.
- **`diet_kept` stays in the schema, unused.** The card said to drop it, but CI applies every file twice on one database (`.standards/ci-migrate.sh`), and the second pass runs `022`, which names `diet_kept`. A merged migration cannot be edited, so 028 keeps the column (commented as legacy) and no code reads or writes it. Dropping it needs the central CI script and the old files to change first.
