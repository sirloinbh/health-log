-- The day's water is judged in three levels (#371) instead of counted in cups: enough, normal, little.
-- NULL means "not checked". The old water cups cannot be mapped to a level, so they are deleted (user decision 2026-11-29);
-- caffeine rows stay. The not-empty rule counts the new column too.
ALTER TABLE day_checks
  ADD COLUMN IF NOT EXISTS water_level text CHECK (water_level IN ('enough', 'normal', 'little'));

DELETE FROM intake_entries WHERE kind = 'water';
ALTER TABLE intake_entries DROP CONSTRAINT IF EXISTS intake_entries_kind_check;
ALTER TABLE intake_entries ADD CONSTRAINT intake_entries_kind_check
  CHECK (kind IN ('coffee', 'tea', 'energy', 'other_caffeine'));

ALTER TABLE day_checks DROP CONSTRAINT IF EXISTS day_checks_not_empty;
ALTER TABLE day_checks ADD CONSTRAINT day_checks_not_empty CHECK (
  diet_level IS NOT NULL OR water_level IS NOT NULL OR sleep_good IS NOT NULL OR memo IS NOT NULL
  OR mood IS NOT NULL OR energy IS NOT NULL OR stress IS NOT NULL
);
