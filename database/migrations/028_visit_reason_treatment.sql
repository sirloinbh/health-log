-- A clinic visit is the date, the clinic, why you went and what treatment you got (#378).
-- Old visits keep what they said: the note becomes the reason (cut to 300 characters) and the
-- procedure names, in the order entered, become the treatment. Department, cost and the per-procedure
-- details (area, amount, cost, note) are dropped with the procedures table.
ALTER TABLE clinic_visits
  ADD COLUMN IF NOT EXISTS reason text CHECK (char_length(reason) BETWEEN 1 AND 300),
  ADD COLUMN IF NOT EXISTS treatment text CHECK (char_length(treatment) BETWEEN 1 AND 300);

-- Run only while the old columns exist: on a fresh database 015 is applied again after this file and
-- recreates an empty clinic_procedures, so the table alone is not proof of old data.
DO $$
BEGIN
  IF to_regclass('public.clinic_procedures') IS NOT NULL AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clinic_visits' AND column_name = 'note'
  ) THEN
    EXECUTE $sql$
      UPDATE clinic_visits v
      SET reason = NULLIF(left(v.note, 300), ''),
          treatment = NULLIF(left((
            SELECT string_agg(p.name, ', ' ORDER BY p.position)
            FROM clinic_procedures p WHERE p.visit_id = v.id), 300), '')
      WHERE v.reason IS NULL AND v.treatment IS NULL
    $sql$;
  END IF;
END $$;

DROP TABLE IF EXISTS clinic_procedures;
ALTER TABLE clinic_visits DROP COLUMN IF EXISTS department;
ALTER TABLE clinic_visits DROP COLUMN IF EXISTS cost;
ALTER TABLE clinic_visits DROP COLUMN IF EXISTS note;
