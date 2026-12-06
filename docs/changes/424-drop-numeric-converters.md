# #424 Drop the last NUMERIC converters

- `meals.ts`, `goals.ts` and `report.ts` type their rows with numbers, as the pool's NUMERIC and int8 parsers already return, and the `Number(...)` / `optionalNumber` conversions are gone.
- `withNumbers` and `optionalNumber` are deleted from `backend/src/numbers.ts` with their test; only `hasTwoDecimalsAtMost` stays.
- `symptoms.ts` and `content-search.ts` already select API-named columns, so they need no change. This is the last PR of #424.
