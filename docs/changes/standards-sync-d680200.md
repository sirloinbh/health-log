# Central standards sync d680200: refresh the lockfile

The sync raised shared package versions in `package.json`, but the lockfile still pinned the old ones, so `npm ci` failed.

## Change

- `package-lock.json`: regenerated with `npm install --ignore-scripts --package-lock-only`.
- `backend/test/sign-in.test.ts`: the /me expectation includes the new auth-client 1.2.0 fields.

## Checks

- Local run: lockfile only. CI runs the full checks.
