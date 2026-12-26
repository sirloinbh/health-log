# Fix today_summary after sleep became a judgment (#524)

`today_summary` answered 500 for every date. It read `sleep_records`, which `036_sleep_level.sql` (#373) had dropped before the tool was added (#439).

- `backend/src/today-summary.ts`: reads `day_checks.sleep_level` and shows it with the Daily check's words (Slept well, Normal, Slept little).
- The same query summed `calories` without `servings`, so 1.5 servings of 200 kcal counted as 200. It now multiplies by servings, like the day's list and `list_meals`.
- `backend/test/ai-tools.integration.test.ts`: calls the tool through its route on the migrated tables. Before the fix it failed with 500 (`relation "sleep_records" does not exist`).
- `backend/test/today-summary.test.ts`: the formatter cases with a sleep judgment.

No migration and no change to stored rows.

## Verification

- The integration test failed before the fix and passes after it, on a local PostgreSQL 17 database with all migrations applied.
- The result of the full check is in the PR.

## Production logs

Read on the server on 2026-12-26 (read-only): the logged 500s on `/internal/tools/today_summary` say `relation "sleep_records" does not exist`, once each morning from 2026-12-23. No recent deploy caused them; they started when something began to call the tool every morning.
