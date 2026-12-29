# Ask before Back, the menu or the search leaves a day with unsaved input (#563)

Issue: [#563](https://github.com/sirloinbh/health-log/issues/563)

## Purpose

#534 made the day swipe, day links, chips and date field safe. The browser's Back button, the main menu, links inside the cards and a page picked in the search still left the day and dropped what was typed.

## Changes

- `frontend/src/app.tsx`: the app runs on React Router's data router (`createBrowserRouter`) instead of `BrowserRouter`. It has one route around the whole app; the pages stay in `Routes`. Only a data router can hold back a navigation. An error is handed on, so the router's own error screen for developers never shows.
- `frontend/src/daily.tsx`: while a form holds unsaved input, `useBlocker` holds back every move to another address and the shared "Discard unsaved changes?" dialog asks. This covers links, the main menu, the search, Back and Forward. Keep editing stays on the day; Discard goes on to where the person was heading.
- `frontend/src/daily-nav.tsx`: the day links no longer ask by themselves, because the page now does it for them.

## Decision: no extra history entry

sirloinbh/study-log#763 keeps one extra history entry on top of the page and catches clicks on links. Its fixes were about cleaning that entry up, and it cannot see a page picked in the search. The router's blocker needs no extra entry, so there is nothing to clean up after a save, and it sees the search as well. The shared hook `useUnsavedChanges` and its dialog are still used; the hook is made to be called from a router's blocker.

## Verification

- `frontend/src/daily.test.tsx`: the main menu, the page's own menu item, Back and a page picked in the search ask first, with Keep editing and (for the first three) Discard; Back leaves in one step without a question once nothing is unsaved. The tests of #534 pass unchanged.
- The commands and results are in the pull request. The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- The "Skip to main content" link adds a history entry the router did not make. Going Back from another day to exactly that entry is not asked about.
- A food name typed in the "Add food" panel is not counted after the panel is closed (#534).
