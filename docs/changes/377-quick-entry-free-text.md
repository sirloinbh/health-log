# #377 Quick entry adds a free-text item

## What changed

- `/quick` has a text field and an Add button above the recent items: typing a name adds one serving to today's "What I ate" list (with an estimate, as in #382). The recent items stay one tap each.
- The empty-state text points to the field first and the daily record second.
- The water button was already removed by #371 (lane-1), and `quick-entry-text.ts` is gone, so nothing else needed deleting; `use-intake-day.ts` is still used by the caffeine card, so it stays. There is no PWA shortcut text in the repo to change.
- A test covers the empty field, the trimmed name, the one serving sent, and the field clearing.

## Verification

See the PR.
