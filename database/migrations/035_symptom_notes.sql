-- Short notes on a pain or symptom of a day, with no clinic visit needed (#380). Several notes per day.
-- Medical details are sensitive: the API never logs the text, and tests and docs use made-up values only.
CREATE TABLE IF NOT EXISTS symptom_notes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  note_date date NOT NULL,
  note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS symptom_notes_date_idx ON symptom_notes (note_date, id);
