-- Smoking, drinking and sugar are yes/no checks on the day (#372): smoked, drank, much_sugar.
-- NULL means "not checked". Old habit rows are converted before the old tables go (user decision 2026-11-29):
--   any drink row -> drank = true; drinking recorded with no drink -> drank = false;
--   cigarettes > 0 -> smoked = true; cigarettes = 0 -> smoked = false; not recorded -> NULL.
-- There is no old data for much_sugar (the junk-food mark on meals stays unused).
ALTER TABLE day_checks
  ADD COLUMN IF NOT EXISTS smoked boolean,
  ADD COLUMN IF NOT EXISTS drank boolean,
  ADD COLUMN IF NOT EXISTS much_sugar boolean;

-- The old rule does not know the new columns, so it goes before the conversion adds rows that need them.
ALTER TABLE day_checks DROP CONSTRAINT IF EXISTS day_checks_not_empty;

DO $$
BEGIN
  IF to_regclass('habit_days') IS NOT NULL THEN
    INSERT INTO day_checks (record_date, smoked, drank)
    SELECT h.record_date,
      CASE WHEN h.cigarettes IS NULL THEN NULL ELSE h.cigarettes > 0 END,
      CASE WHEN NOT h.drinks_recorded THEN NULL
           ELSE to_regclass('habit_drinks') IS NOT NULL
                AND EXISTS (SELECT 1 FROM habit_drinks d WHERE d.record_date = h.record_date) END
    FROM habit_days h
    ON CONFLICT (record_date) DO UPDATE
      SET smoked = EXCLUDED.smoked, drank = EXCLUDED.drank, updated_at = now();
  END IF;
END $$;

DROP TABLE IF EXISTS habit_drinks;
DROP TABLE IF EXISTS habit_days;

ALTER TABLE day_checks ADD CONSTRAINT day_checks_not_empty CHECK (
  diet_level IS NOT NULL OR water_level IS NOT NULL OR smoked IS NOT NULL OR drank IS NOT NULL
  OR much_sugar IS NOT NULL OR sleep_good IS NOT NULL OR memo IS NOT NULL
  OR mood IS NOT NULL OR energy IS NOT NULL OR stress IS NOT NULL
);
