# Keep the junk food mark when a food is added again (#535)

Issue: [#535](https://github.com/sirloinbh/health-log/issues/535)

## Purpose

A food recorded as junk food lost the mark the second time it was added, so the weekly and monthly counts were too low from then on.

## Changes

- `GET /api/meals/recent` also answers `isJunk` for each item: the mark of the newest entry of that name.
- `POST /api/meals/:date` with a name and no `isJunk` keeps the mark that name had last. A mark in the request wins. This also covers names that are no longer among the recent items.
- `backend/src/estimate.ts`: the stored food an estimate creates takes the item's mark.
- `frontend/src/use-food-suggestions.ts`: one place decides what an add sends. The recent items on the daily card and on Quick entry send the mark. A typed name that is one stored food is still added by id, except when it was last eaten as junk food and the stored food is not marked: then it goes by name with the mark, and the server still fills in the food's numbers.
- The "Junk food" box shows the known mark of the typed name. Clearing it is sent and is kept the next time.

The rule of #38 stays: a food added by id brings the stored food's own mark.

The recent list does not answer a `foodId`, although the issue suggested it. Adding by id would bring the stored food's mark instead of the item's.

## Verification

- `backend/test/junk.integration.test.ts`: an item added again by name counts for the week and the month, and a given mark wins.
- `backend/test/estimate.integration.test.ts`: the food an estimate saves has the mark, and adding it by id is junk food again.
- `backend/test/meals.integration.test.ts`: a recent item has the mark of its newest entry.
- `frontend/src/meals.test.tsx` and `frontend/src/quick-entry.test.tsx`: a recent item and a typed name send the mark, and clearing the box is sent.
- The commands and results are in the pull request. The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- Entries already recorded without the mark are not changed, and neither are stored foods that an earlier estimate saved without it. For such a food whose newest entry is unmarked, the box stays locked, so the mark cannot be set on the screen. [#562](https://github.com/sirloinbh/health-log/issues/562) asks the user how to solve that.
- Not checked in a real browser.
