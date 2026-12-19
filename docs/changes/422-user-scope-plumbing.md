# #422 Stage 1: tell Postgres who is asking (user scope plumbing)

- Issue: https://github.com/sirloinbh/health-log/issues/422 (epic sirloinbh/project-standards#1321)
- Branch: `feat/422-user-scope-plumbing`

## Purpose

Every signed-in request's queries run on a connection whose `app.user_id` is the signed-in user. This is the base the row-level security policies of the next stage read. This stage changes no table and no query, so it is safe to deploy.

## Changes

- `backend/src/user-scope.ts`: `userScope` (keeps `req.user.id` for the request; 401 with no user; `/api/health` passes) and `scopedPool` (sets `app.user_id` on every connection a request uses and resets it on release, destroying a connection that cannot be reset). Same design as study-log#577 stage 1.
- `backend/src/app.ts`: with the sign-in on, routes get the scoped pool and `userScope` runs right after the sign-in. Without the sign-in (local run, tests) nothing changes.
- `backend/test/user-scope.test.ts`: four tests with a fake pool. `backend/test/sign-in.test.ts`: the fake pool gets `connect`.

## Next stages (same issue)

1. Migration for the user tables: `user_id`, owner backfill, indexes, row-level security, cross-user tests, scoping export and backup (project-standards#1631). Held for the user's OK because it rewrites existing rows.
2. The AI tools and reminders (no request user).
