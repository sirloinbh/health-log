# #380 Symptoms card on the Daily record

## What changed

- A "Symptoms" card on the Daily record lets you jot down a pain or symptom as a short note (1 to 500 characters) with no clinic visit. A day can hold several notes (at most 50); each can be edited and deleted (with a confirmation). A failed load offers "Try again"; a failed add or edit keeps the text, shows the reason next to the field and leaves the focus on the button.
- API `/api/symptoms/:date`: `GET` lists the day's notes, `POST` adds one, `PUT /:id` replaces the text and `DELETE /:id` removes it; each answers the whole day. A note is reached only through its own day. No message repeats the note and nothing logs it (medical details are sensitive).
- Migration `035_symptom_notes.sql` adds `symptom_notes` (`id`, `note_date`, `note` 1 to 500 characters, `created_at`, `updated_at`).
- CSV export: a new "Symptoms" kind (`id,date,note`), also in the all-in-one zip; a note that starts like a formula is kept as text.
- Weekly report: `GET /api/report` also answers `symptoms: { count, notes }` (the newest 20 notes of the period); the Dashboard shows a "Symptoms" card after the condition comparison.
- `docs/openapi.json` regenerated. The 500-character limit is kept as the card said.

## Verification

See the PR.
