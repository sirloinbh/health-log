-- Where the numbers of a day's food item came from (#382). NULL: not estimated (a stored food, or a
-- row from before this column). 'pending': an estimate is on its way. 'estimated': copied from a
-- stored food or estimated by Claude. 'failed': no estimate could be made. 'manual': typed in by
-- hand, which an estimate never overwrites.
ALTER TABLE meal_entries
  ADD COLUMN IF NOT EXISTS estimate_status text
  CHECK (estimate_status IN ('pending', 'estimated', 'failed', 'manual'));
