# Clinic page: monthly visit timeline, a view switch and undo on delete (#438)

The Clinic page now shows one list at a time. A segmented control (Visits, Medications) switches them, and the choice is in the address: `/visits?view=medications` shows the medicines, no `view` shows the visits. A visit's "Prescribed medication" link (`?visit=`), the old `/medications` address and the daily card's "View medication records" link open the Medications view.

Visits are grouped by month under sticky headings (`GroupedList`) and shown on a timeline (`Timeline`). Visits and medicines are deleted with swipe-to-delete (`SwipeToDelete`): swipe a row left, or Tab to its Delete button. The confirm dialog is gone. Delete hides the record at once and shows an "Undo" toast (`toastWithUndo`, 6 seconds). Undo brings it back and sends nothing. When the toast ends, the app sends the `DELETE`; if that fails, the record comes back and the reason is shown. Closing the tab inside the 6 seconds leaves the record in place (nothing was sent).

The empty, loading and error states of both lists are unchanged.

| File                                         | Change                                                                           |
| -------------------------------------------- | -------------------------------------------------------------------------------- |
| `frontend/src/clinic.tsx`                    | `SegmentedControl`; the view in `?view=`                                         |
| `frontend/src/visit-groups.ts`               | Groups visits by month                                                           |
| `frontend/src/visit-timeline.tsx`            | Month groups, timeline entries, swipe-to-delete                                  |
| `frontend/src/visits.tsx`, `medications.tsx` | Hide, undo and delayed delete; keep `?view=` when a link's own words are removed |
| `frontend/src/medication-card.tsx`           | Swipe-to-delete in place of the confirm dialog                                   |
| `frontend/src/use-record-page.ts`            | `remove(..., quiet)` skips the "Deleted" toast and focus move                    |
| `frontend/src/app.tsx`, `visit-card.tsx`     | Old medication address and daily link open the Medications view                  |
| tests                                        | `clinic`, `visits`, `medications` tests, new `visit-groups` test                 |

## Tests

`npm run test -w frontend -- src/clinic.test.tsx src/visits.test.tsx src/medications.test.tsx src/visit-groups.test.ts`: all passed. `npm run lint`, `npm run typecheck` and `npm run format:check` passed. The full suite runs in CI. The browser check at 390×844 and 1440×900 (swipe by touch) stays a user step.
