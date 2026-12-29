# The day summary survives a failed refresh and announces its loading (#550)

Issue: [#550](https://github.com/sirloinbh/health-log/issues/550)

## Purpose

One failed background refresh replaced the loaded checklist with an error that had no retry, and the loading label never reached the page.

## Changes

- `frontend/src/daily-summary.tsx`: the error shows only when there is no data, with a "Try again" button (`RetryButton`). The loading state is a labelled `role="status"` with `aria-busy`, as on the other cards.

## Decisions

- A failed refresh with data on screen shows no message, as on the caffeine and symptoms cards. The next refresh corrects it.

## Verification

- `frontend/src/daily-summary.test.tsx`: a failed refresh with data, Try again after a failed first read, and the loading label.
- Real Chrome at 390x844 and 1440x900, the built app on a scratch database with invented records (2026-12-30): the checklist stays after a failed refresh, and Try again loads it after a failed first read.
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.
