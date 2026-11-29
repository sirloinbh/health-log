-- The "no eating after" goal (#328, 025) is removed (#374): meals have no time of day any more
-- (#375), so there is nothing to judge. Every last_meal goal row and change is deleted, and the
-- goals checks stop allowing the item. Safe to run again.
DELETE FROM goals WHERE item = 'last_meal';
ALTER TABLE goals DROP CONSTRAINT IF EXISTS goals_item_check;
ALTER TABLE goals ADD CONSTRAINT goals_item_check
  CHECK (item IN ('calories', 'protein', 'sleep', 'sober_days'));
ALTER TABLE goals DROP CONSTRAINT IF EXISTS goals_target_range;
ALTER TABLE goals ADD CONSTRAINT goals_target_range CHECK (
  target IS NULL
  OR (item = 'calories' AND target BETWEEN 100 AND 10000)
  OR (item = 'protein' AND target BETWEEN 1 AND 1000)
  OR (item = 'sleep' AND target BETWEEN 60 AND 1440)
  OR (item = 'sober_days' AND target BETWEEN 1 AND 7)
);
