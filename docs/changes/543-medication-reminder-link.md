# Point the medication reminder link at the Medications view (#543)

Issue: [#543](https://github.com/sirloinbh/health-log/issues/543)

## Purpose

"Medication records" in a reminder opened the list of clinic visits. Since #438 the medicines are a view of that page, which the link did not ask for.

## Changes

- `frontend/src/reminder-text.ts`: the link of a medicine's reminder adds `?view=medications`.

## Verification

- `frontend/src/reminders.test.tsx` expects the new address; before, it held the wrong one.
- Real Chrome at 390x844 and 1440x900 against a scratch database with an invented medicine (2026-12-30): pressing the link opens the Medications view with that medicine.
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.
