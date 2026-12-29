# The first-run guide no longer asks for settings that change nothing (#549)

Issue: [#549](https://github.com/sirloinbh/health-log/issues/549)

## Purpose

The guide asked for a time zone, a weight unit and a currency, but no screen uses them and they could not be changed later.

## Changes

- `frontend/src/first-run-guide.tsx`: only the welcome screen is left. "Get started" opens the app at once and saves the defaults that the server answered (Asia/Seoul, kg, KRW), so the guide stays away in other browsers too. This browser also remembers it, in case the save fails. "Skip for now" is gone, because there is nothing left to skip.

## Decisions

- Stop asking, instead of using the settings. The coordinator chose this, not the owner. The card allows it, it can be undone, and nothing is deleted.
- The `user_settings` table, `GET` and `PUT /api/settings` and all stored values stay. A user with no row still reads the defaults.

## Verification

- `frontend/src/first-run-guide.test.tsx`: no fields, the values that are saved, and a failed save.
- `backend/test/user-settings.integration.test.ts` on a temporary PostgreSQL 17: a new user reads the defaults.
- BROWSER
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.
