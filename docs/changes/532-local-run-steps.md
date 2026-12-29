# Run steps that start the app, and a current feature list (#532)

Issue: [#532](https://github.com/sirloinbh/health-log/issues/532)

## Purpose

Neither documented way to start the app worked with the files as shipped: `npm run dev` stopped with "AUTH_INTERNAL_URL is required", and `docker compose up` stopped with "OWNER_USER_ID is required". The README also listed features that are gone.

## Changes

- `.env.example`: adds `OWNER_USER_ID` and a commented `AUTH_DISABLED=1`, each with what it is for, and drops the claim that an unset `AUTH_INTERNAL_URL` is enough locally.
- `README.md`: two ways to run, on the PC without the sign-in and as containers with it, with the networks, the migrations and the package token that were missing. The feature list no longer names drinks, pasted text or the Foods page.
- `backend/test/env-example.test.ts`: the example file starts the API once `AUTH_DISABLED` is uncommented, and every setting `compose.yaml` reads is explained.

## Decisions

- `AUTH_DISABLED=1` stays commented out, so nobody runs without the sign-in by copying the file.

## Verification

- The new test, and a real start of the API from the example file with only the database address and port changed: it answers `/api/health`, and without `AUTH_DISABLED` it refuses to start (2026-12-30).
- Not checked: the container steps, because the PC is short of memory. They follow `compose.yaml`, `backend/src/user-scope.ts` and `database/README.md`.
