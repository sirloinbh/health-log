# Adding a visit, medicine, lab result or symptom note is safe to retry (#538)

Issue: [#538](https://github.com/sirloinbh/health-log/issues/538)

## Purpose

When a save reached the server but its answer was lost, pressing Save again stored the record a second time, with a second reminder and a doubled export row. Only meals were protected (#196).

## Changes

- `backend/src/visits.ts`, `medications.ts`, `labs.ts`, `symptoms.ts`: the POST routes run once per `Idempotency-Key`, with the helper and the table that meals use. A retry gets the first answer; the same key with another record is a 409. Without the header they work as before.
- `backend/src/openapi.ts`, `docs/openapi.json`: the header and the 409 on these four routes.
- `frontend/src/lib/query-writes.ts`: `useApiWrite` sends an `Idempotency-Key` with every POST. The key stays the same until that request succeeds or a different one is sent. Meals had their own code for this, which is gone together with `frontend/src/retry-key.ts`, a copy of the managed `lib/retry-keys.ts`.
- `frontend/src/visit-dialog.tsx`: uses `use-record-save.ts` and `record-form.tsx` like the medicine and lab dialogs, instead of its own copies of the same code.

## Decisions

- The key is kept after every failure, not only after no answer: a proxy can answer 502 for a save that went through. That is safe, because a refused request stores no key and simply runs again.
- The table keeps its name `meal_request_keys`; a rename would need a migration for no gain.

- The first version put the key into the two save paths. It passed the tests, but the JavaScript total went to 255.1 KiB, over the budget of 255. `main` was exactly at 255. One place for the key and the removed copies bring it back to 255.0.

## Verification

- `backend/test/record-retry.integration.test.ts`: for each route, the same key and body twice, one after the other and at the same moment, give one row and one answer; another body with that key is refused; a refused add stores no key.
- `frontend/src/visits.test.tsx`, `labs.test.tsx`, `symptoms.test.tsx`: Save again after a failure sends the same key, and the next record a new one. Medicines use the same code as lab results.
- The screens look the same, so there was no browser check. The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- Closing the dialog after a failure and typing the record again counts as a new record.
- The stored answer holds a copy of the record until a keyed add at least a day later removes it, also when the record itself is deleted. It is kept apart per user, like the record.
