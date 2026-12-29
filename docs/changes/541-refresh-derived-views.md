# Refresh goals, the report and the day summary after record changes (#541)

Issue: [#541](https://github.com/sirloinbh/health-log/issues/541)

## Purpose

Screens worked out from the records stayed on old data for up to 30 seconds after a save, so the save looked lost: the dashboard report, the day summary after a save on another page, the check rates of other days, and the goals after a meal estimate arrived.

## Changes

- `frontend/src/lib/query-writes.ts`: `refreshGoalsAfter` is now `refreshAfter`. Besides the goal results it marks as old the report (meals, checks, body, intake, symptoms, goals), the day summary (meals, checks, body) and, after a check, the other cached days of the same week or month. What is on screen is read again at once; the rest when it is next opened.
- `frontend/src/meals.tsx`: when an item stops waiting for its estimate, the day counts as changed, because it was judged while the calories were unknown.
- `frontend/src/daily-summary.tsx`: its own subscription to every save is gone. It worked only while the block was on screen.
- `frontend/src/goals.tsx` and `use-meal-add.ts` use the shared week and path helpers instead of their own copies, which keeps the JavaScript within its budget of 255 KiB.

## Decisions

- Symptom and caffeine saves do not refresh the day summary, although the issue lists them: the summary counts only meals, body, check and sleep, so the extra read could not change anything.

## Verification

- `frontend/src/query-writes.test.ts`: which kind of record marks what as old, and the week and month edges of a check.
- `frontend/src/meals.test.tsx`: with both cards on screen, a late estimate is judged again without a save, and polling alone does not judge again.
- `frontend/src/report.test.tsx`: opening the dashboard right after a save reads the report again; without a save it does not.
- Real Chrome at 390x844 and 1440x900 against a scratch database with invented records (2026-12-30): a late estimate is judged by the goals without a reload, and the dashboard opened right after a Quick entry add shows the new record.
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- An estimate that arrives while the meal card is closed is noticed when the card opens again; until then an open dashboard can be up to 30 seconds old.
