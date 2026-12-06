# Bottom tab bar on the phone (#432)

`App` now runs the shared `AppShell` with `navigation="adaptive"`: under 768px a bottom tab bar (with the safe-area inset), from 768px a navigation rail, from 1280px the sidebar.

| File                                                 | Change                                                                                                                                                                                         |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/app.tsx`                               | `navigation="adaptive"`; Dashboard moves before Lab results so the four bar tabs are Daily record, Quick entry, Clinic and Dashboard. Lab results, Level and Settings open from the More sheet |
| `frontend/src/app.test.tsx`                          | Menu tests pick the sidebar or the bottom bar (three "Main menu" landmarks now exist); new test for the four tabs, `aria-current` and the More sheet                                           |
| `frontend/src/test/main-menu.ts` + five domain tests | Shared `mainMenu()` helper: the other tests that click a menu link pick the sidebar landmark                                                                                                   |
| `e2e/bottom-tab-bar.spec.ts`                         | At 390x844 Quick entry opens with one tap, the active tab has `aria-current`, More lists the other pages                                                                                       |

## Notes

- The issue says "sidebar at md and up". The managed shell's adaptive mode uses a rail between 768px and 1280px instead; the shell is managed, so this follows it as is.
- No visual baselines exist in this repo (`toHaveScreenshot` is not used), so none were updated.
- Tab order in the bar is DOM order, so keyboard focus follows Daily record, Quick entry, Clinic, Dashboard, More.
