# Keyboard focus stays in the card after inline edits and one-tap buttons (#551)

Issue: [#551](https://github.com/sirloinbh/health-log/issues/551)

## Purpose

Closing an inline edit form, deleting a symptom, pressing a recent item and removing the last drink dropped the keyboard focus to the page.

## Changes

- `frontend/src/use-inline-edit.ts` (new): the open state of a row's edit form. After Save or Cancel, focus goes back to the row's Edit button. Meal items and symptom notes use it.
- `frontend/src/use-heading-focus.ts` (new): moves focus to a card's heading once the pressed button is gone. The symptoms card uses it after a delete. The same code was copied in seven other files; they use the hook now, with no change in behavior. This keeps the JavaScript total under its limit.
- `frontend/src/meals.tsx`, `intake.tsx`: the recent items while an add is running, and the minus button at zero, use `aria-disabled` and ignore presses, instead of `disabled`.

## Decisions

- The card proposed `BusyButton` for the recent items. It would show a spinner in every item at once and move the row, so they use the same `aria-disabled` rule without the spinner.
- The Edit button is disabled while a save runs, so the focus waits until it is enabled. It does not take the focus from a place the user moved to meanwhile.
- The four cards #548, #549, #550 and #551 are small screen changes and share one pull request, because the check queue is slow.

## Verification

- `frontend/src/save-focus.test.tsx`: the four flows, with the cancel and the save of both forms.
- The tests of every card that uses the shared hook passed.
- Real Chrome at 390x844 and 1440x900, the built app on a scratch database with invented records (2026-12-30): the four flows from the keyboard keep focus in the card.
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.
