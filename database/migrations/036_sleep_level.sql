-- Sleep is one judgment a day (#373): sleep_level is good, normal or short; NULL means "not checked".
-- Old data is converted where it can be (user decision 2026-11-29):
--   sleep_good true -> good, false -> short. The old sleep_good column stays as unused legacy, like diet_kept,
--   because earlier migrations name it and CI replays every migration on one database.
--   sleep_records (bed and wake times, hours, stages, Garmin source) are dropped without conversion: hours
--   do not map to a judgment without inventing thresholds. Daily backups hold the old rows.
ALTER TABLE day_checks
  ADD COLUMN IF NOT EXISTS sleep_level text CHECK (sleep_level IN ('good', 'normal', 'short'));

-- The old rule does not know the new column.
ALTER TABLE day_checks DROP CONSTRAINT IF EXISTS day_checks_not_empty;

UPDATE day_checks
SET sleep_level = CASE WHEN sleep_good THEN 'good' ELSE 'short' END
WHERE sleep_good IS NOT NULL AND sleep_level IS NULL;

DROP TABLE IF EXISTS sleep_records;

-- The sleep-hours goal goes with the hours.
DELETE FROM goals WHERE item = 'sleep';
ALTER TABLE goals DROP CONSTRAINT IF EXISTS goals_item_check;
ALTER TABLE goals ADD CONSTRAINT goals_item_check
  CHECK (item IN ('calories', 'protein', 'sober_days'));
ALTER TABLE goals DROP CONSTRAINT IF EXISTS goals_target_range;
ALTER TABLE goals ADD CONSTRAINT goals_target_range CHECK (
  target IS NULL
  OR (item = 'calories' AND target BETWEEN 100 AND 10000)
  OR (item = 'protein' AND target BETWEEN 1 AND 1000)
  OR (item = 'sober_days' AND target BETWEEN 1 AND 7)
);

ALTER TABLE day_checks ADD CONSTRAINT day_checks_not_empty CHECK (
  diet_level IS NOT NULL OR water_level IS NOT NULL OR smoked IS NOT NULL OR drank IS NOT NULL
  OR much_sugar IS NOT NULL OR sleep_level IS NOT NULL OR memo IS NOT NULL
  OR mood IS NOT NULL OR energy IS NOT NULL OR stress IS NOT NULL
);
