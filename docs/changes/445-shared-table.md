# #445 Use the shared Table

Part of project-standards#1177 (second round). Four data tables use the kit `Table` components instead of raw `<table>` markup with their own scroll wrappers and cell classes.

## Change

| File                                                                                    | Content                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/body.tsx`, `daily-bars.tsx`, `lab-trend-card.tsx`, `report-condition.tsx` | `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell`. The kit table is its own labelled, focusable scroll region, so the local `overflow-x-auto` wrappers are gone. The daily-bars table gets a `sr-only` caption (it had none) |

## Notes

- Left: `Field`, `StatCard` and the trend chart.
- The tables now have the kit border, header background and padding (visual change; names and texts are unchanged).
