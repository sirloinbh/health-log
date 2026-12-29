# Show an error with Reload when a lazy chunk fails to load (#533)

Issue: [#533](https://github.com/sirloinbh/health-log/issues/533)

## Purpose

Each page is its own file (#425). When one could not be downloaded, after a deploy or on a weak connection, the whole app turned white.

## Changes

- New `frontend/src/load-boundary.tsx`: `LoadBoundary` keeps a failure inside, and `PageBoundary` shows the shared error state with a Reload button.
- `frontend/src/app.tsx`: `PageBoundary` is around the pages, so the navigation stays. Opening another address clears the error.
- `frontend/src/lib/lazy-page.tsx`: a page whose file failed to load is imported again the next time it is shown. The failed one is dropped only once the error is on screen, because dropping it at once would make React import it again without end.
- `frontend/src/meals.tsx`: the "Add food" panel has its own boundary with a message and a Try again button. The recent items and the other cards stay usable.

The page offers Reload and not Try again: after a deploy the old file is gone, and only a reload finds the new one.

## Verification

- `frontend/src/load-boundary.test.tsx`: a rejecting loader shows the error with Reload, is not tried again on its own, and is imported again when the page is opened again or retried.
- `frontend/src/failed-chunks.test.tsx`: in the app, a page that fails keeps the menu working; a failed food form leaves the meal card usable.
- The commands and results are in the pull request. The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- Not checked in a real browser. Whether a second import of the same address asks the server again is up to the browser; Reload always does.
