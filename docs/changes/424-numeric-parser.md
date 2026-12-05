# #424 Read NUMERIC columns as numbers and drop the foods mapper

- `backend/src/app.ts` registers a type parser for NUMERIC (oid 1700), next to the DATE and int8 parsers, so queries that name their columns as the API does return numbers directly.
- `backend/src/foods.ts`: `FoodRow` becomes `Food` with numeric fields, and `toFood` is deleted. The other modules (body, labs, meals, goals) still call `withNumbers` and `optionalNumber`, which accept numbers; they move in later PRs of #424, then `numbers.ts` loses those helpers.
- `backend/test/numeric-parser.test.ts` checks the parser with two-decimal values.
