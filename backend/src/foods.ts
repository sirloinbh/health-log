import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { charCount, likePattern } from './text.js';

export const searchQuery = z.object({
  q: z
    .string({ error: 'The search term is not valid' })
    .trim()
    .refine((value) => charCount(value) <= 100, 'The search term must be 100 characters or fewer')
    .default(''),
  offset: z
    .string({ error: 'The list offset is not valid' })
    .regex(/^\d{1,7}$/, 'The list offset is not valid')
    .transform(Number)
    .default(0),
});

/** How many foods one list or search request returns; the response says where the next page starts. */
const foodPageSize = 100;

// The columns come back under their API names and NUMERIC as numbers (the pool's type parser, app.ts).
type Food = {
  id: number;
  name: string;
  brand: string | null;
  category: string | null;
  servingSize: number;
  servingUnit: string;
  calories: number | null;
  carbs: number | null;
  protein: number | null;
  fat: number | null;
  sugars: number | null;
  sodium: number | null;
  sourceType: string;
  sourceUrl: string | null;
  checkedOn: string | null;
  isJunk: boolean;
};

const columns = `id, name, brand, category, serving_size AS "servingSize",
  serving_unit AS "servingUnit", calories, carbs, protein, fat, sugars, sodium,
  source_type AS "sourceType", source_url AS "sourceUrl", checked_on AS "checkedOn",
  is_junk AS "isJunk"`;

/**
 * The food search. Foods are shared by every account, so no route changes them (#531): they come from the
 * migrations and from stored estimates.
 */
export function foodsRouter(pool: Pool) {
  const router = Router();

  router.get('/', async (req, res) => {
    const { q, offset } = searchQuery.parse(req.query);
    // One row past the page says whether another page exists, without counting every match.
    // Pages only add up if every food has one place in the order. A name and brand are already
    // unique; id keeps that true even if the rule is ever relaxed.
    // The screens show a food as "brand name" (#198), so the search runs on that text: it also
    // finds the name alone or the brand alone, and concat_ws drops a missing brand. search_alias holds
    // the Korean text a seeded food had before it was renamed to English (#351): it is searched but
    // never returned, so a Korean search still finds the food.
    const { rows } = await pool.query<Food>(
      `SELECT ${columns} FROM foods
       WHERE $1 = '' OR concat_ws(' ', brand, name, search_alias) ILIKE $2
       ORDER BY name, brand NULLS FIRST, id
       LIMIT $3 OFFSET $4`,
      [q, likePattern(q), foodPageSize + 1, offset],
    );
    const more = rows.length > foodPageSize;
    res.json({
      foods: rows.slice(0, foodPageSize),
      nextOffset: more ? offset + foodPageSize : null,
    });
  });

  return router;
}
