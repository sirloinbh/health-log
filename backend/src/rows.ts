/**
 * The only row of a query that always answers with one (an aggregate, an `INSERT ... RETURNING`). Throws if there is
 * none, so a broken query fails loudly instead of reading from `undefined`.
 */
export function oneRow<T>(rows: readonly T[]): T {
  const [row] = rows;
  if (row === undefined) throw new Error('The query returned no row');
  return row;
}
