import type { Pool } from 'pg';

import type { Estimate, Estimator } from './claude-call.js';
import type { Db } from './db.js';
import { inTransaction } from './db.js';

// The same spelling on both sides: no case, no spaces ("Kimchi stew" finds "kimchistew").
const squash = (sql: string) => `lower(regexp_replace(${sql}, '[[:space:]]+', '', 'g'))`;

/**
 * Fills a new item's numbers from a stored food with the same name (or brand and name, or the
 * Korean search alias), per serving. The item keeps the name and junk mark it was typed with.
 * Resolves to whether a food matched; a food with no calories is not a match.
 */
export async function fillFromFood(db: Db, entryId: number, name: string) {
  const { rowCount } = await db.query(
    `UPDATE meal_entries e SET food_id = f.id, brand = f.brand, serving_size = f.serving_size,
       serving_unit = f.serving_unit, calories = f.calories, carbs = f.carbs, protein = f.protein,
       fat = f.fat, sugars = f.sugars, sodium = f.sodium, estimate_status = 'estimated'
     FROM (
       SELECT * FROM foods
       WHERE calories IS NOT NULL AND (
         ${squash('name')} = ${squash('$1')}
         OR ${squash("concat_ws(' ', brand, name)")} = ${squash('$1')}
         OR ${squash('search_alias')} = ${squash('$1')}
       )
       ORDER BY (source_type = 'estimate'), id LIMIT 1
     ) f
     WHERE e.id = $2`,
    [name, entryId],
  );
  return (rowCount ?? 0) > 0;
}

const store = async (pool: Pool, entryId: number, name: string, estimate: Estimate) => {
  await inTransaction(pool, async (client) => {
    // A food by this name that has no numbers (so it did not match) stays as it is. The new food takes the
    // item's junk food mark, because adding the food again brings the food's mark (#535).
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO foods (name, serving_size, serving_unit, calories, carbs, protein, fat, sugars,
         sodium, source_type, is_junk)
       VALUES ($1, 1, 'serving', $2, $3, $4, $5, $6, $7, 'estimate',
         COALESCE((SELECT is_junk FROM meal_entries WHERE id = $8), false))
       ON CONFLICT (name, (COALESCE(brand, ''))) DO NOTHING
       RETURNING id`,
      [
        name,
        estimate.calories,
        estimate.carbs,
        estimate.protein,
        estimate.fat,
        estimate.sugars,
        estimate.sodium,
        entryId,
      ],
    );
    // Only an item still waiting takes it: a number typed by hand in the meantime stays.
    await client.query(
      `UPDATE meal_entries SET food_id = $2, serving_size = 1, serving_unit = 'serving',
         calories = $3, carbs = $4, protein = $5, fat = $6, sugars = $7, sodium = $8,
         estimate_status = 'estimated'
       WHERE id = $1 AND estimate_status = 'pending'`,
      [
        entryId,
        rows[0]?.id ?? null,
        estimate.calories,
        estimate.carbs,
        estimate.protein,
        estimate.fat,
        estimate.sugars,
        estimate.sodium,
      ],
    );
  });
};

/**
 * Estimates one waiting item after it was saved: the answer to the add never waits for it. Any
 * failure leaves the item saved with "no estimate". Never rejects.
 */
export async function estimateItem(
  pool: Pool,
  entryId: number,
  name: string,
  estimator: Estimator,
): Promise<void> {
  try {
    await store(pool, entryId, name, await estimator(name));
  } catch (cause) {
    console.error(
      JSON.stringify({
        level: 'warn',
        event: 'estimate_failed',
        entryId,
        message: cause instanceof Error ? cause.message : 'unknown error',
      }),
    );
    await markFailed(pool, entryId);
  }
}

const markFailed = async (db: Db, entryId: number) => {
  try {
    await db.query(
      "UPDATE meal_entries SET estimate_status = 'failed' WHERE id = $1 AND estimate_status = 'pending'",
      [entryId],
    );
  } catch {
    // The row stays 'pending'; a read shows it as "no estimate" once it is old enough.
  }
};
