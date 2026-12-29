# today_summary no longer reports unknown calories as 0 kcal (#537)

Issue: [#537](https://github.com/sirloinbh/health-log/issues/537)

## Purpose

The home screen showed "0 kcal" for a day whose calories are unknown, and a partial total as if it were complete. In this project unknown is NULL, never 0.

## Changes

- `backend/src/today-summary.ts`: the total stays NULL when no item has calories, and the items without calories are counted.
- The Calories item reads "Unknown" when no calories are known, "400 kcal or more" when some items are unknown, and "1,850 kcal" as before when all are known. A real 0 stays "0 kcal".

## Verification

- `backend/test/today-summary.test.ts`: the all-unknown, partly unknown and real-zero cases.
- `backend/test/ai-tools.integration.test.ts`: the tool itself on a scratch local PostgreSQL 17, with a partly unknown and an all-unknown day.
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- The home screen is another app and shows the text as it comes; it was not opened for this change.
- An estimated total is not marked as an estimate here.
