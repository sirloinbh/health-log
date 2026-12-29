# A visible Delete button on visits and medicines (#548)

Issue: [#548](https://github.com/sirloinbh/health-log/issues/548)

## Purpose

A visit or a medicine could only be deleted by a swipe or by tabbing to a hidden button, so a mouse user saw no way to do it.

## Changes

- `frontend/src/visit-timeline.tsx`, `medication-card.tsx`: a Delete button beside Edit. It calls the same delete, with the same Undo toast. The swipe is unchanged.

## Verification

- `frontend/src/visits.test.tsx`, `medications.test.tsx`: both buttons, the one in the row and the one behind it, hide the record, offer Undo and delete when the toast ends.
- BROWSER
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- A keyboard or screen reader user meets two Delete buttons with the same name in each row: the shared swipe component has its own. Removing it from the tab order is a change in `sirloinbh/project-standards`.
