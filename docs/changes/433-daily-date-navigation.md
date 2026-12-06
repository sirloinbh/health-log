# #433 Choose the day with a date picker, chips and a swipe

- New `frontend/src/daily-nav.tsx` holds the date navigation, moved out of `daily.tsx`: previous and next day links (unchanged), the design-system `DateField` (typed date plus calendar popover, limited to `earliestDate`..`latestDate`), `QuickDateChips` with Today and Yesterday, and a Sunday-to-Saturday week strip. A day of the previous week opens in two taps.
- The chips wait for the server's today; they never fall back to the browser clock.
- The out-of-range message stays in an always-present live region, and typing, blur and history rules of the old input are kept (one history entry per typed edit).
- New `frontend/src/daily-swipe.ts`: a sideways swipe on the cards goes to the previous or next day (ignored on fields, dialogs and tables, and for mostly vertical moves). The cards enter with the managed `Reveal` from the side of travel; reduced motion turns the animation off through the managed tokens.
- design-system#123 is done (its sub-issues are closed and `components/motion`, `achievement` and `onboarding` are synced), so this card is no longer blocked by it.
- Tests: `daily.test.tsx` (chips, week strip, calendar range, swipe) and `daily-swipe.test.ts`. The old Today link became the Today chip.

## Checks

- `npm run check` passes (backend and frontend tests, lint, build) against a throwaway test DB.
- Browser check on the local app: 390×844 (no sideways scroll; field, chips and week strip fit in three rows) and 1440×900 (week strip spans the content width), both on 2026-12-03. Swiping by touch is covered by the unit tests only; a real phone check is left to the user.
