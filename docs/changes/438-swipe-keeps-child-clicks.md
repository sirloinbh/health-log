# Controls inside a swipe row keep their clicks (#438)

Design-system 1.9.0 made `SwipeToDelete` capture the pointer on every press in its row. A captured pointer sends the release elsewhere, so a click on a button or link inside the row never fires. On the Clinic page this broke "Edit" and "Prescribed medication" on visits, and "Edit" on medication cards.

`own-press.ts` is put on the content of each swipe row (the visit entry and the medication card): a press that starts on a button, link, field or summary stops there, and a press on plain area still swipes the row. The shared component should capture only after a clear horizontal move; that fix belongs in sirloinbh/design-system (reported to the coordinator).

| File                                                     | Change                          |
| -------------------------------------------------------- | ------------------------------- |
| `frontend/src/own-press.ts`, `own-press.test.tsx`        | The helper and its test         |
| `frontend/src/visit-timeline.tsx`, `medication-card.tsx` | Use it on the swipe row content |

## Tests

`npm run test -w frontend -- src/own-press.test.tsx src/visits.test.tsx src/medications.test.tsx`: 45 passed. Lint passed. The browser check of the Edit buttons on the running app is a user step.
