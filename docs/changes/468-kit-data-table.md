# Lab results table uses the kit DataTable (#468)

The results table under the lab trend chart (Date, Result, Change, Range) lists every result of one test, often over many years. It now uses the kit `DataTable` from design-system 1.3.0: the Date, Result and Range headings sort (`aria-sort`) and a long history is paged (12 rows). The filter box and the Columns list are off; there are four columns and one test at a time. The Change column is not sortable because it is relative to the previous result.

| File                                   | Change                                                       |
| -------------------------------------- | ------------------------------------------------------------ |
| `frontend/src/lab-trend-card.tsx`      | The results table is a `DataTable`; same columns and wording |
| `frontend/src/lab-trend-card.test.tsx` | A sort test                                                  |

The table still opens oldest first, as the API sends the results. The "Change over time" table in the body card is a fixed set of rows and stays a plain `Table`.

## Tests

`npm run test -w frontend -- src/lab-trend-card.test.tsx src/labs.test.tsx`: 15 passed. Lint, format and typecheck pass. Full check and e2e run in CI.
