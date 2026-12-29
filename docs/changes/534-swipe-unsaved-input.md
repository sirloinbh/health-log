# Keep unsaved daily input when the day changes (#534)

Issue: [#534](https://github.com/sirloinbh/health-log/issues/534)

## Purpose

Another day starts every card of the Daily record again. A sideways swipe, or a day link, dropped answers that were not saved yet without a word.

## Changes

- New `frontend/src/unsaved-forms.ts`: a form tells the page around it that it holds unsaved input. The Daily check, Body, symptom (new note and edit) and item-numbers forms use it. Input that was put back to its first value does not count, and neither does a save that is on its way (#71 covers those).
- `frontend/src/daily.tsx`: a day swipe does nothing while a form holds unsaved input. It does not ask, because a sideways thumb move while answering is rarely meant as a swipe.
- `frontend/src/daily-nav.tsx`: the previous and next links, the week strip, the chips and the date field ask with the shared "Discard unsaved changes?" dialog first. A click that opens a new tab does not ask.
- While there is unsaved input, closing or reloading the tab shows the browser's own question. This comes with the shared hook.

## Verification

- `frontend/src/daily.test.tsx`: a swipe that starts on an answer button keeps the day and the answers, and moves the day again once nothing is unsaved; the next link, week strip, chip and typed date ask first, with Keep editing and Discard; the body and symptom forms are asked about too.
- `frontend/src/meals.test.tsx`: changed item numbers are reported as unsaved until they are put back.
- The commands and results are in the pull request. The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- The browser's Back button and the main menu still leave the day without a question. The app's router cannot hold those back.
- A food name typed in the "Add food" panel is not counted after the panel is closed.
- Not checked in a real browser or on a phone.
