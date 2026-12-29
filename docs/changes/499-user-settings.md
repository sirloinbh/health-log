# #499 Per-user settings and the first-run guide

- Issue: https://github.com/sirloinbh/health-log/issues/499 (project-standards#1327; pilot: study-log#735)
- Branch: `feat/499-user-settings`

## Changes

- `database/migrations/039_user_settings.sql`: the `user_settings` table (body of `USER_SETTINGS_SQL`) with forced row-level security on `app.user_id`. No backfill: a user who saved nothing reads the owner's defaults (Asia/Seoul, kg, KRW), so nothing changes for the owner. It creates a table only; no existing row changes.
- `backend/src/app.ts`: mounts `settingsHandlers(pool)` at `GET` and `PUT /api/settings` (the scoped pool, after the sign-in). `backend/src/openapi.ts` and `docs/openapi.json` describe both.
- `frontend/src/first-run-guide.tsx`: until `saved` is true, shows the welcome screen, then the settings form with the browser's time zone filled in. "Skip for now" is remembered in this browser. A failed load, or a run without sign-in, never blocks the app. Wrapped around the shell in `app.tsx`.
- Backup and restore pick the table up on their own (they read every table of the schema); `backup.integration.test.ts` lists it as empty in the seed.
- Tests: `backend/test/user-settings.integration.test.ts` (defaults, per-user isolation, 400 on a bad value; needs the test DB), `frontend/src/first-run-guide.test.tsx`; `app.test.tsx` answers `/api/settings`.

## Later change

Since #549 the guide shows only the welcome screen and asks for no settings.

## Not done

- The body weight screens do not use the weight unit yet, and dates do not use the time zone: the values are stored for the app to adopt (own card).
- `trackAction('onboarding-done')`: health-log has no `lib/feedback.ts` (the feedback feature is off here).
- Empty-state next steps: the pages already have empty states with descriptions; no change was needed beyond the guide.

## Verification

- Frontend: full vitest run, 1236 tests pass. `tsc` (frontend, backend, e2e), eslint and prettier on the changed files are clean.
- The integration test and the migration (run twice by CI) need the test database: run by CI.

## Rollback

Revert the PR; the table is unused by older code and can stay (`DROP TABLE user_settings` removes it). The owner sees the guide once on the first load (`saved: false`) and can skip it.
