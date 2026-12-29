# Show the lab "Show more" button when filters match no loaded result (#542)

Issue: [#542](https://github.com/sirloinbh/health-log/issues/542)

## Purpose

With filters that matched nothing loaded, the lab list said "Show more to look further back" but hid the button, so an older result could not be reached.

## Changes

- `frontend/src/labs.tsx`: the button shows whenever more pages exist, whatever the filters leave of the loaded ones.

## Verification

- `frontend/src/labs.test.tsx`: a filter that matches nothing on the first page still offers the button, and pressing it finds the result on the next page.
- Real Chrome at 390x844 and 1440x900 against a scratch database with invented results (2026-12-30): the same steps with 21 results.
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- The filters still work on the loaded results only, so an old test can take several presses. Sending the filters to the server is not worth a follow-up now: the list holds a few results a year and the name search already asks the server.
