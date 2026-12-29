# Caffeine taps run in order and are safe to retry (#540)

Issue: [#540](https://github.com/sirloinbh/health-log/issues/540)

## Purpose

Two overlapping taps could be answered out of order and leave the older count on screen. When the answer of a tap was lost, the card kept the old count, the user tapped again, and the drink was stored twice.

## Changes

- `backend/src/intake.ts`: the add runs once per `Idempotency-Key`, with the helper the other records use (#538). A retry adds nothing. It answers the day as it is now, not the stored first answer, because other taps may have changed the day since.
- `backend/src/openapi.ts`, `docs/openapi.json`: the header and the 409 on this route.
- `frontend/src/lib/query-writes.ts`: `useApiWrite` has two new options. `inOrder` runs the writes of one key one after another. `attempt` separates a retry from the same request sent as a new action.
- `frontend/src/use-intake-day.ts`: taps of a day run in order, and a failed tap reads the day again and marks the report old.

## Decisions

- Two coffees are the same request, so the request alone cannot say whether a tap is a retry. A tap keeps the failed tap's key only while the card shows the same count and no other tap was saved since. When the day read again already shows the lost drink, the next tap is a new drink.
- Two quick taps where the first one's answer is lost count as one drink. The card then shows the server's count and the error message, so the user can tap again.

## Verification

- `backend/test/intake.integration.test.ts` (temporary PostgreSQL 17): the same key twice at one moment and once later stores one row; a later retry answers the current day; the same key for another drink is a 409.
- `frontend/src/intake.test.tsx`: quick taps wait for each other, a lost answer followed by another tap, a repeat before the count was read again, an add after a lost add and a remove. The new tests fail on the old hook.
- The screen looks the same, so there was no browser check. The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- A page that was open before the deploy sends one key for two overlapping taps of the same drink, so those count as one until the page is reloaded.
