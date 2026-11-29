-- The day's diet is judged in three levels (#370) instead of a yes/no: kept, normal, overate.
-- NULL means "not checked". Old rows are mapped: true -> kept, false -> overate (no old row can be normal).
ALTER TABLE day_checks
  ADD COLUMN IF NOT EXISTS diet_level text CHECK (diet_level IN ('kept', 'normal', 'overate'));

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'day_checks' AND column_name = 'diet_kept'
  ) THEN
    UPDATE day_checks
    SET diet_level = CASE WHEN diet_kept THEN 'kept' ELSE 'overate' END
    WHERE diet_kept IS NOT NULL AND diet_level IS NULL;
  END IF;
END $$;

ALTER TABLE day_checks DROP CONSTRAINT IF EXISTS day_checks_not_empty;
-- diet_kept stays as an unused legacy column: CI applies every file twice on one database
-- (.standards/ci-migrate.sh), so 022 must still find it when it runs again. No code reads or writes it.
COMMENT ON COLUMN day_checks.diet_kept IS 'Legacy (#370): replaced by diet_level; not read or written.';
ALTER TABLE day_checks ADD CONSTRAINT day_checks_not_empty CHECK (
  diet_level IS NOT NULL OR sleep_good IS NOT NULL OR memo IS NOT NULL
  OR mood IS NOT NULL OR energy IS NOT NULL OR stress IS NOT NULL
);
