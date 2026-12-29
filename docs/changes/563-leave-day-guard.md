# Ask before Back, the menu or the search leaves a day with unsaved input (#563)

Issue: [#563](https://github.com/sirloinbh/health-log/issues/563)

## Purpose

#534 made the day swipe, day links, chips and date field safe. The browser's Back button, the main menu, links inside the cards and a page picked in the search still left the day and dropped what was typed.

## Changes

- New `frontend/src/leave-guard.tsx` and `use-leave-guard.ts`: while a page asks for it, every move to another address waits for an answer. It wraps the navigator of `BrowserRouter`, which all links, the main menu and the search go through, and it catches the browser's popstate event for Back and Forward: it returns to the page first and then asks. It is the direct child of the router, so that its popstate listener is added, and called, before the router's own.
- `frontend/src/daily.tsx`: while a form holds unsaved input, the shared "Discard unsaved changes?" dialog is that question. Keep editing stays on the day; Discard goes on to where the person was heading.
- `frontend/src/daily-nav.tsx`: the day links no longer ask by themselves, because the guard now does it for them.

## Decisions

- **Not the router's own `useBlocker`.** It needs React Router's data router. The first version used it, and the JavaScript total grew to 274 KiB, over the budget of 255 KiB. The guard uses `UNSAFE_NavigationContext` instead, a name React Router does not promise to keep; the tests of the menu and the search fail if an update changes it.
- **No extra history entry.** sirloinbh/study-log#763 keeps one extra entry on top of the page and catches clicks on links. Its fixes were about cleaning that entry up, and it cannot see a page picked in the search. This guard adds no entry, so there is nothing to clean up after a save.

## Verification

- `frontend/src/daily.test.tsx`: the main menu, the page's own menu item, Back and a page picked in the search ask first, with Keep editing and (for the first three) Discard; Back leaves in one step without a question once nothing is unsaved. The tests of #534 pass unchanged.
- Real Chrome against a local test database, at 390x844 and 1440x900 (2026-12-29): the menu, Back, a day link and a search result ask and Keep editing keeps the answer; Discard goes on; after a save Back is one silent step; a swipe over unsaved answers keeps the day. This run found that Back was not held at first: Chrome calls the window's listeners in the order they were added, which jsdom did not show.
- The commands and results are in the pull request. The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- The "Skip to main content" link adds a history entry the router did not make. Going Back from another day to exactly that entry is not asked about, because such an entry has no position to return from.
- A food name typed in the "Add food" panel is not counted after the panel is closed (#534).
