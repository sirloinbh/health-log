# Filter chips on the lab list (#437)

The Lab results page has the kit `SearchFilters` under the trend card: one group of chips for the test name (every recorded test, from `/api/labs/names`) and one for the range status (Below range, In range, Above range, No range). The chosen filters show as removable chips with "Clear all". The text search still goes to the server.

The chips narrow the results that are already loaded (the list is paged, newest first). When nothing loaded matches and more pages exist, the page says to use "Show more" to look further back.

| File                         | Change                                     |
| ---------------------------- | ------------------------------------------ |
| `frontend/src/labs.tsx`      | `SearchFilters` and the client-side filter |
| `frontend/src/labs.test.tsx` | A test for both groups, clear and no match |

## Not in this change

Chart brushing for the period is blocked: the managed `BrushChart` always prints a summed "total", which has no meaning for lab values, and a line chart cannot be brushed. Requested in sirloinbh/design-system#264. #437 stays open for it.

## Tests

`npm run test -w frontend -- src/labs.test.tsx src/lab-trend-card.test.tsx`: 16 passed. The browser check at 390×844 and 1440×900 is a user-todo (needs the running stack).
