# #422 Stage 2: user_id and row-level security on the tables of user data

- Issue: https://github.com/sirloinbh/health-log/issues/422 (epic sirloinbh/project-standards#1321; also project-standards#1631)
- Branch: `feat/422-user-scope-tables`

## Purpose

Every table of user data gets a `user_id` and a row-level security policy, so one user cannot read or change another's rows. Builds on stage 1 (`app.user_id` set per request, #496).

## Changes

- `database/migrations/038_user_scope.sql`: for 16 tables, adds `user_id` (default: the connection's `app.user_id`, else `'local'`), gives the existing rows to the owner (database setting `app.owner_id`; the file fails and changes nothing when rows exist and it is not set), `NOT NULL`, an index, `ENABLE` and `FORCE ROW LEVEL SECURITY`, and one policy `<table>_user_isolation`. The "one per person" keys now include `user_id`: the primary keys of `app_settings`, `body_records`, `day_checks`, `goals` and `meal_request_keys`, `foods_name_brand_key` and `meal_combos_name_key` (the `ON CONFLICT` of the body, check, goal and estimated-food saves follow).
- Foods are per user: the 286 seeded foods go to the owner, and a new user starts with none. A shared catalog is a follow-up. A seed-only database (CI, a fresh volume) gives them to `'local'`; any other table with rows still needs `app.owner_id`. `docs/food-data.md` says how research migrations name the owner.
- Shared on purpose, no `user_id`: the Level module tables (central module, owner only in the API).
- `backend/src/user-scope.ts`: `dbIsolated`, `accessFromEnv` (refuses to start without `OWNER_USER_ID` when the role skips row-level security), `userScope(access)` (while the role skips it, only the owner is let in; `/level` and `/backup/restore` are the owner's alone), `runAsUser` and `toolsAsCaller` (a read AI tool runs as the caller; a write tool already sets the caller in `standard/tools.ts`).
- `backend/src/backup.ts` and `export.ts` (project-standards#1631): the backup and the exports hold only the signed-in user's rows, never write `user_id`, and the Level tables only for the owner. The restore replaces only the restorer's rows (no more `TRUNCATE` of user tables), ignores any `user_id` in the file, and never lowers an id sequence. The restore is the owner's alone: ids in a file can collide with another user's ids (follow-up: id mapping).
- `compose.yaml` passes `OWNER_USER_ID`.
- Tests: `user-scope.integration.test.ts` runs as a role that row-level security applies to; `user-scope.test.ts` has the access and tool cases; `migrations.integration.test.ts`: a database set up before the history re-runs only the files before 038, because the older seed files name the old foods key in their `ON CONFLICT` (a re-run of them after 038 cannot work and never happens on a database that has a history).

## Before the merge (user steps, in this order)

1. On the server, take a dump as `ubuntu` (see the PR body), then: `ALTER DATABASE health SET app.owner_id = '<owner's shared-auth user id>'`.
2. In `/opt/health-log/.env`: `OWNER_USER_ID=<the same id>`. Without it the new API refuses to start and the deploy rolls back.

## Not done

- Until the database role is one that row-level security applies to (a user step), only the owner can use the API; other accounts get 403.
- The per-user restore, and a shared food catalog for new users.

## Verification

See the PR body.
