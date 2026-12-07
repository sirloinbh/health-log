# Highlight the typed words in the food suggestions (#492)

`FoodNameField` passes `renderOption` to the managed `Combobox` (design-system 1.8.0, synced in #490), so each suggestion draws its name with `SearchTermHighlight`: the typed words are wrapped in `mark` and bold, not colour only. The option's accessible name stays the plain food name, and picking an option works as before. This is the part #434 left out.

| File                                | Change                                       |
| ----------------------------------- | -------------------------------------------- |
| `frontend/src/food-name-field.tsx`  | `renderOption` with `SearchTermHighlight`    |
| `frontend/src/meals.test.tsx`       | The stored-food test also expects the `mark` |
| `frontend/src/quick-entry.test.tsx` | The same on the quick-entry page             |

Closes #492. Browser look at 390×844 stays a user-todo (the option text is plain, so layout is unchanged).
