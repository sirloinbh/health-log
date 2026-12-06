# #428 Mutation keys and per-card invalidation

## What changed

- Deleted `frontend/src/writes.ts` (the `asRequest` / `useIsMutating` tracker keyed by request variables, `onWriteSettled`, and `putAnswer`).
- Added `frontend/src/lib/query-writes.ts` (app-owned; `lib/query.ts` is a managed file and has no `mutationKey` option):
  - `useApiWrite(key, options)`: a write whose variables are its request. The `key` of the path it changes becomes the `mutationKey`.
  - `useReadAfterWrites(...prefixes)`: reads `useIsMutating` with a predicate on the `mutationKey`, instead of on mutation variables.
  - `putAnswer`: moved here unchanged.
  - `goalKeysChangedBy(path)` / `refreshGoalsAfter`: each successful write marks only the goal results it changes as old (a day's meals: that day; a day's check: the days of its Monday-to-Sunday week; goals: all days). This replaces the goal card's subscription to every settled write.
- All cards and hooks that used `asRequest` (`meals`, `use-meal-add`, `body`, `checks`, `goals`, `goals-settings`, `use-intake-day`, `symptoms`, `visits`, `visit-dialog`, `reminders`, `use-record-page`, `use-record-save`) now use `useApiWrite` with their own key.
- The test helper `write()` in `test/query.tsx` builds its mutation with a `mutationKey` and the same goals refresh.

## Behavior notes

- A failed write no longer makes the goal card read again (it changes nothing on the server).
- No card calls an argument-less `invalidateQueries`.

## Tests

- New: saving a meal reads the goals again but not the symptoms (`goals.test.tsx`).
- Existing goals, meals, checks, symptoms, visits, reminders and medications tests cover the read-after-write wait.
