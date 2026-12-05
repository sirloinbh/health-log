# #424 Drop the body and labs row mappers

- `backend/src/body.ts` and `backend/src/labs.ts` use the NUMERIC type parser added in the foods step: `BodyRow` and `LabRow` carry numbers, and `toRecord`, `toResult` and the `withNumbers` calls are deleted.
- `withNumbers` and `optionalNumber` stay for `meals.ts` and `goals.ts`, which convert SUM results and are left for the next PR of #424.
