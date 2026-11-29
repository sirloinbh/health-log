# #374 Remove the last-meal time goal

## What changed

- The "no eating after" goal (#328) is gone: meals have no time of day since #375, so nothing is left to judge. The Goals settings and the day card show no "Eating time" card, and `PUT /api/goals/last_meal` no longer exists (it answers 400 like any unknown goal).
- Migration `032_remove_last_meal_goal.sql` deletes every `last_meal` row (the goal and its changes) and narrows the `goals_item_check` and `goals_target_range` constraints to the four remaining goals. The migration test checks both the deletion and the refusal of a new row.
- `backend/src/goals.ts` loses `last_meal`, `judgeLastMeal` and `clockText`; `frontend/src/goal-text.ts` and `goals.tsx` lose the time field, `toLastMealTarget` and the "Eating time" group; the tests for them are removed.
- The calorie and protein goals stay and judge the day's totals, which include the estimates of #382. The reports use no meal slot or slot time (they were already slot-free), so no report part changed.
- `docs/openapi.json` regenerated.

## Decisions

- The card said that removing the goal is the agent's reading (no meal times remain). Keeping an optional time on each item instead would have meant closing this card; the user's decision of 2026-11-28 does not ask for it, so the goal is removed.
- Old data: `last_meal` goal rows are deleted, not converted. There is no other field they could become. The daily backup runs on the server.

## Verification

See the PR for the commands and results.
