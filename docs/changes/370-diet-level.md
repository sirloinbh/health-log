# #370 Three-level daily diet judgment

- Issue: [#370](https://github.com/sirloinbh/health-log/issues/370)
- Branch: `feat/370-diet-level`
- Parent: #367 Judge the day with simple levels instead of numbers

## Purpose

The Daily check asked "Did you keep your diet?" as yes/no. The day is now judged in three levels: Kept, Normal, Overate. Not per meal and not by calories.

## Changes

- Migration `028_diet_level.sql` replaces `day_checks.diet_kept` (boolean) with `diet_level` (`kept`, `normal`, `overate`; NULL = not checked) and rebuilds the `day_checks_not_empty` CHECK from the current schema (diet_level, sleep_good, memo, mood, energy, stress).
- **Old data (user decision 2026-11-29):** `true` becomes `kept` and `false` becomes `overate`. No old row can be `normal`. An unchecked row stays NULL. The old column is then dropped.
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
- Replaying every migration on a database that already ran 028 now fails at `022` (it names `diet_kept`). A merged migration cannot be edited, and compose no longer mounts migrations into initdb (#218), so only a database without a history table could hit it. The migration test now replays from the schema as it was before 028 instead.
