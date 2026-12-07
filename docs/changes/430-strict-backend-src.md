# #430 Strictest tsconfig: backend source

Part of #430 (first of several PRs). The managed tsconfig files are switched to the strictest preset only at the end, by `features.strictestTsconfig` in project-standards. This PR fixes what the five flags (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`) report in `backend/src`, found by running `tsc` with the flags on the command line.

## What changed

- New `backend/src/rows.ts` with `oneRow(rows)`: the only row of a query that always answers with one (an aggregate or `INSERT ... RETURNING`); it throws if there is none. Used in `checks`, `day-summary`, `goals`, `intake`, `labs`, `meals`, `medications`, `report`, `symptoms` and `visits` instead of `rows[0]` (no `!` or `as`).
- `process.env.X` and `req.query.from/to` are read with brackets (`noPropertyAccessFromIndexSignature`).
- `createApp` options accept `undefined` for `auth`, `toolsPublicKey` and `workoutMemoUrl`, so `server.ts` can pass values read from the environment; the rate limit option is only passed when set.
- `request-keys.ts` and `shared/contract.ts` (synced to `backend/src/contract.ts`) handle a missing element instead of assuming it.

## Not in this PR

`backend/test` and `frontend` errors (and the files lane-1 and lane-2 are still changing) come in later PRs.

## Checks

- `tsc -p backend/tsconfig.check.json` with the five flags: no error in `backend/src`.
- New `backend/test/rows.test.ts`.
