# #427 Split the goals and meals screens

- `goals.tsx` (was about 500 lines) keeps the screen; the settings form moves to `goals-settings.tsx`, shared query keys to `goals-shared.ts`.
- `meals.tsx` keeps the screen; entry rows, totals and the junk summary move to `meal-parts.tsx`, the paths and query key to `meal-paths.ts`, and the add-item state to `use-add-item.ts`.
- No behavior change; existing tests pass unchanged except import paths.
