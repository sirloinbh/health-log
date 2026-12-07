# #434 Add food with a combobox, recent foods and a servings stepper in a bottom sheet

- `meals.tsx`: "Add food" opens the managed `AdaptivePanel` (a bottom sheet under 768px, a side drawer from 768px). Inside are the food box, a "Recent foods" list while the box is empty (a tap fills the box), the `NumberInput` stepper for the amount (step 0.5, lowest 0.5, typing still works and the two-decimal rule is unchanged) and the junk mark. The Add button is in the panel footer, so it stays in view. The panel closes after an add and opens empty for the next one. The one-tap recent buttons stay on the card.
- New `food-name-field.tsx` and `use-food-suggestions.ts`: the managed `Combobox` shows "Recently eaten" (from `/api/meals/recent`) and "Stored foods" (from the existing `GET /api/foods?q=`, asked after a 250 ms pause in typing). A name that is exactly one stored food is added by `foodId`, so it brings its numbers and its junk mark (the junk box is disabled with a note); any other name is added as typed, and the box says "No stored food matches. It is added as typed."
- `quick-entry.tsx`: the same food box and `foodId` rule; the page itself is already the phone page, so it has no sheet.
- No backend change: the existing recent and search routes cover it.
- Not done: search-term highlight inside the suggestions. The managed `Combobox` renders plain text options and has no way to render an option, so `SearchTermHighlight` cannot be used there without editing a managed file.

## Tests

- `meals.test.tsx`: the form tests now open the panel; new tests for recent foods in the panel, a stored food added by id, a name nothing matches, and the stepper (step and lowest value).
- `quick-entry.test.tsx`: a stored food added by id and the no-match hint.

## Checks

- `npm run check` passes against a throwaway test DB; `npm run knip` reports nothing for these files.
- Browser check on the local app: at 390×844 the panel is a bottom sheet (no sideways scroll); "Add food" → a recent chip → "Add" is three taps. Typing "nong" suggested the stored "Nongshim Test Ramen", and adding it with 1.5 servings recorded it by id with its numbers (750 kcal). At 1440×900 the panel is a right-hand drawer with the Add button at the bottom.
- Bundle: the panel is its own lazy chunk (`add-food-panel.tsx`). The entry chunk went from 191.5 to 190.6 kB gzip; the lazy chunk adds about 12.6 kB gzip to the total JS.
