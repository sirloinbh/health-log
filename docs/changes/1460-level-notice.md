# #1460 Use the shared Notice on the Level screens

- The hand-rolled `role="alert"` paragraphs in `level/level-page.tsx` (`ErrorText`) and `level/level-setup.tsx` now render the shared `Notice`, so the live region is always in the page and the first error is announced.
- The re-plan test finds the alert that has text, because `Notice` keeps empty alert regions in the page.
- Left as they are by design: the loading paragraphs, and the header health line on the Dashboard and in `app.tsx` (a persistent status line, not a message about an action).
