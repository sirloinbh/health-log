import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import type { Estimator } from './claude-call.js';
import { maxAmount, periodsOf } from './contract.js';
import { parseDate } from './dates.js';
import { type Db, inTransaction, snapshotRead } from './db.js';
import { estimateItem, fillFromFood } from './estimate.js';
import { hasTwoDecimalsAtMost } from './numbers.js';
import { fingerprintOf, oncePerKey, requestKeyOf } from './request-keys.js';
import { oneRow } from './rows.js';
import { HttpError, parseId } from './standard/http.js';
import { charCount } from './text.js';

const nutrients = ['calories', 'carbs', 'protein', 'fat', 'sugars', 'sodium'] as const;

/** How many servings of a food item. */
const servingsInput = z
  .number({ error: 'The quantity must be a number' })
  .positive('The quantity must be greater than 0')
  .max(999, 'The quantity is too large')
  .refine(hasTwoDecimalsAtMost, 'The quantity can have at most 2 decimal places');

const junkInput = z.boolean({ error: 'The junk food flag is not valid' });

export const entryInput = z
  .object(
    {
      servings: servingsInput,
      foodId: z
        .number({ error: 'The food is not valid' })
        .int('The food is not valid')
        .positive('The food is not valid')
        .optional(),
      name: z
        .string({ error: 'Enter a food name' })
        .trim()
        .refine((value) => value.length >= 1, 'Enter a food name')
        .refine((value) => charCount(value) <= 100, 'The food name must be 100 characters or fewer')
        .optional(),
      calories: z
        .number({ error: 'Calories must be a number' })
        .min(0, 'Calories must be 0 or more')
        .max(maxAmount, 'Calories are too large')
        .refine(hasTwoDecimalsAtMost, 'Calories can have at most 2 decimal places')
        .optional(),
      // Typed-in food only: a stored food brings its own mark. Left out, the item keeps the mark its name had last.
      isJunk: junkInput.optional(),
    },
    { error: 'The request body is not valid' },
  )
  .superRefine((entry, ctx) => {
    if (entry.foodId !== undefined) {
      if (entry.name !== undefined || entry.calories !== undefined || entry.isJunk !== undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'A chosen food and manual entry cannot be used together',
        });
      }
      return;
    }
    if (entry.name === undefined) {
      ctx.addIssue({ code: 'custom', message: 'Choose a food or enter a name' });
    }
  });

const nutrientValue = (label: string) =>
  z
    .number({ error: `${label} must be a number` })
    .min(0, `${label} must be 0 or more`)
    .max(maxAmount, `${label} is too large`)
    .refine(hasTwoDecimalsAtMost, `${label} can have at most 2 decimal places`)
    .nullable();

/** A change of one item: its amount, its junk food mark and numbers typed by hand, per serving (null clears one). */
export const entryEditInput = z
  .object(
    {
      servings: servingsInput.optional(),
      isJunk: junkInput.optional(),
      calories: nutrientValue('Calories').optional(),
      carbs: nutrientValue('Carbs').optional(),
      protein: nutrientValue('Protein').optional(),
      fat: nutrientValue('Fat').optional(),
      sugars: nutrientValue('Sugars').optional(),
      sodium: nutrientValue('Sodium').optional(),
    },
    { error: 'The request body is not valid' },
  )
  .refine(
    (input) => Object.values(input).some((value) => value !== undefined),
    'Enter at least one value',
  );

type Nutrient = (typeof nutrients)[number];

const perNutrient = <T extends z.ZodType>(value: T) =>
  z.object(Object.fromEntries(nutrients.map((key) => [key, value])) as Record<Nutrient, T>);
const junkPeriod = z.object({
  from: z.string(),
  to: z.string(),
  times: z.number().int(),
  days: z.number().int(),
  calories: z.object({ value: z.number().nullable(), missing: z.number().int() }),
});

/** What the meal routes answer with: the whole day, with each number for the servings eaten. */
export const mealDay = z.object({
  entries: z.array(
    z.object({
      id: z.number().int(),
      foodId: z.number().int().nullable(),
      name: z.string(),
      brand: z.string().nullable(),
      servings: z.number(),
      servingSize: z.number().nullable(),
      servingUnit: z.string().nullable(),
      isJunk: z.boolean(),
      estimate: z.enum(['pending', 'estimated', 'failed', 'manual']).nullable(),
      ...perNutrient(z.number().nullable()).shape,
    }),
  ),
  totals: perNutrient(z.object({ value: z.number().nullable(), missing: z.number().int() })),
  junk: z.object({ week: junkPeriod, month: junkPeriod }),
});

// Each row is one entry under its API names, plus the day's totals in the window columns.
// NUMERIC and int8 columns both come back as numbers (the pool's type parsers, app.ts).
type DayRow = {
  id: number;
  foodId: number | null;
  name: string;
  brand: string | null;
  servings: number;
  servingSize: number | null;
  servingUnit: string | null;
  isJunk: boolean;
  estimate: string | null;
} & Record<Nutrient | `${Nutrient}Total`, number | null> &
  Record<`${Nutrient}Missing`, number>;

// Multiplied in the database: NUMERIC is exact, so 1.5 × 123.45 cannot pick up binary float errors.
const eaten = nutrients.map((key) => `round(${key} * servings, 2) AS ${key}`).join(', ');
const totals = nutrients
  .map(
    (key) =>
      `sum(${key}) OVER () AS "${key}Total", count(*) FILTER (WHERE ${key} IS NULL) OVER () AS "${key}Missing"`,
  )
  .join(', ');
// One statement sees one snapshot, and the totals add up the rounded rows, so a day's list and its
// totals always agree.
// An estimate still waiting after a few minutes was lost (the server restarted): it reads as failed.
const estimateColumn = `CASE WHEN estimate_status = 'pending' AND created_at < now() - interval '3 minutes'
    THEN 'failed' ELSE estimate_status END AS estimate`;
const daySql = `WITH eaten AS (
    SELECT id, food_id AS "foodId", name, brand, servings, serving_size AS "servingSize",
      serving_unit AS "servingUnit", is_junk AS "isJunk",
      ${estimateColumn}, ${eaten}
    FROM meal_entries WHERE entry_date = $1
  )
  SELECT *, ${totals} FROM eaten ORDER BY id`;

// Picks the entry's own columns out of a row that also carries the day's totals.
const toEntry = (row: DayRow) => ({
  id: row.id,
  foodId: row.foodId,
  name: row.name,
  brand: row.brand,
  servings: row.servings,
  servingSize: row.servingSize,
  servingUnit: row.servingUnit,
  isJunk: row.isJunk,
  estimate: row.estimate,
  ...Object.fromEntries(nutrients.map((key) => [key, row[key]])),
});

// A day with no rows has no totals to read: no value, and nothing missing.
const toTotals = (row: DayRow | undefined) =>
  Object.fromEntries(
    nutrients.map((key) => [
      key,
      {
        value: row ? row[`${key}Total`] : null,
        missing: row ? row[`${key}Missing`] : 0,
      },
    ]),
  );

type JunkRow = { times: number; days: number; calories: number | null; caloriesMissing: number };

// Junk food of a period (#38): each entry is one time eaten, whatever its servings, and a day with
// several counts once among the days. Calories add up the entries as recorded, like a day's totals.
const junkSql = `SELECT count(*) AS times, count(DISTINCT entry_date) AS days,
    sum(round(calories * servings, 2)) AS calories,
    count(*) FILTER (WHERE calories IS NULL) AS "caloriesMissing"
  FROM meal_entries WHERE is_junk AND entry_date BETWEEN $1 AND $2`;

const junkOf = async (db: Db, period: { from: string; to: string }) => {
  const { rows } = await db.query<JunkRow>(junkSql, [period.from, period.to]);
  const { times, days, calories, caloriesMissing } = oneRow(rows);
  return {
    ...period,
    times,
    days,
    calories: { value: calories, missing: caloriesMissing },
  };
};

// A read runs this in one snapshot (snapshotRead), so the day and its periods agree. A change runs
// it in its own transaction, which sees the change; an entry another tab saves at that same moment
// may show in the periods before the list, until the next read. The AI tool list_meals calls it too (#711).
export const mealsOfDay = async (db: Db, date: string) => {
  const { rows } = await db.query<DayRow>(daySql, [date]);
  const { week, month } = periodsOf(date);
  return {
    entries: rows.map(toEntry),
    totals: toTotals(rows[0]),
    junk: { week: await junkOf(db, week), month: await junkOf(db, month) },
  };
};

/** How many recent items the day list offers as suggestions. */
const recentItemLimit = 8;

/**
 * `estimator` fills in the numbers of a typed item that no stored food matches. Without one, such
 * an item is saved with "no estimate".
 */
export function mealsRouter(pool: Pool, estimator?: Estimator) {
  const router = Router();

  // The last few different items eaten on any day, newest first, for one-tap suggestions, each with
  // the junk food mark of its newest entry, so adding it again can carry the mark (#535). Names
  // match without regard to case; the newest spelling is the one shown. Before '/:date' so that
  // "recent" is not read as a date.
  router.get('/recent', async (_req, res) => {
    const { rows } = await pool.query<{ name: string; isJunk: boolean }>(
      `SELECT name, is_junk AS "isJunk" FROM (
         SELECT DISTINCT ON (lower(name)) id, name, is_junk FROM meal_entries ORDER BY lower(name), id DESC
       ) latest ORDER BY id DESC LIMIT ${recentItemLimit}`,
    );
    res.json({ items: rows.map(({ name, isJunk }) => ({ name, isJunk })) });
  });

  router.get('/:date', async (req, res) => {
    const date = parseDate(req.params.date);
    res.json(
      await inTransaction(pool, (client) => mealsOfDay(client, date), { setup: snapshotRead }),
    );
  });

  // Each change answers with the whole day, so the screen needs no second request. A change and the
  // answer about it succeed together in one transaction. Otherwise a saved entry could be reported
  // as failed, and trying again would count the food twice. The adding route also takes an
  // Idempotency-Key (#196): a retry whose answer was lost gets the first answer, not a second copy.
  router.post('/:date', async (req, res) => {
    const date = parseDate(req.params.date);
    const entry = entryInput.parse(req.body);
    const key = requestKeyOf(req);
    // Set only when this request itself saved an item that still needs an estimate.
    let waiting: { id: number; name: string } | undefined;
    const answer = await inTransaction(pool, (client) =>
      oncePerKey(client, key, fingerprintOf(req, entry), async () => {
        if (entry.foodId !== undefined) {
          const { rowCount } = await client.query(
            `INSERT INTO meal_entries (entry_date, servings, food_id, name, brand, serving_size,
             serving_unit, calories, carbs, protein, fat, sugars, sodium, is_junk, estimate_status)
           SELECT $1, $2, id, name, brand, serving_size, serving_unit, calories, carbs, protein,
             fat, sugars, sodium, is_junk, CASE WHEN source_type = 'estimate' THEN 'estimated' END
           FROM foods WHERE id = $3`,
            [date, entry.servings, entry.foodId],
          );
          if (!rowCount) throw new HttpError(404, 'Food not found');
        } else {
          // Calories typed in are the person's own numbers; without them the item waits for an estimate.
          const typedIn = entry.calories !== undefined;
          const { rows } = await client.query<{ id: number }>(
            `INSERT INTO meal_entries (entry_date, servings, name, calories, is_junk, estimate_status)
           VALUES ($1, $2, $3, $4, COALESCE($5, (
             SELECT is_junk FROM meal_entries WHERE lower(name) = lower($3) ORDER BY id DESC LIMIT 1
           ), false), $6) RETURNING id`,
            [
              date,
              entry.servings,
              entry.name,
              entry.calories ?? null,
              entry.isJunk ?? null,
              typedIn ? 'manual' : estimator ? 'pending' : 'failed',
            ],
          );
          const id = oneRow(rows).id;
          if (!typedIn && estimator && !(await fillFromFood(client, id, entry.name!))) {
            waiting = { id, name: entry.name! };
          }
        }
        return mealsOfDay(client, date);
      }),
    );
    // After the commit, so the item exists for the estimate to find; the answer does not wait for it.
    if (waiting && estimator) void estimateItem(pool, waiting.id, waiting.name, estimator);
    res.status(201).json(answer);
  });

  // Numbers typed by hand for one item replace an estimate, and an estimate never overwrites them. The mark
  // stands for the calories, so an estimated item stays estimated until those are typed (#536). An item still
  // waiting becomes manual with any number, because a late estimate would replace all of them. The amount and the
  // junk food mark are not numbers of the food, so they leave the mark alone (#545).
  router.patch('/:date/entries/:id', async (req, res) => {
    const date = parseDate(req.params.date);
    const id = parseId(req.params.id, 'meal record');
    const { servings, isJunk, ...numbers } = entryEditInput.parse(req.body);
    const answer = await inTransaction(pool, async (client) => {
      const given = nutrients.filter((key) => numbers[key] !== undefined);
      const { rowCount } = await client.query(
        `UPDATE meal_entries SET servings = COALESCE($3, servings), is_junk = COALESCE($4, is_junk),
           ${given.map((key, index) => `${key} = $${index + 5}, `).join('')}
           estimate_status = ${
             numbers.calories !== undefined
               ? "'manual'"
               : given.length > 0
                 ? "CASE WHEN estimate_status = 'estimated' THEN 'estimated' ELSE 'manual' END"
                 : 'estimate_status'
           }
         WHERE id = $1 AND entry_date = $2`,
        [id, date, servings ?? null, isJunk ?? null, ...given.map((key) => numbers[key])],
      );
      if (!rowCount) throw new HttpError(404, 'Meal record not found');
      return mealsOfDay(client, date);
    });
    res.json(answer);
  });

  router.delete('/:date/entries/:id', async (req, res) => {
    const date = parseDate(req.params.date);
    const id = parseId(req.params.id, 'meal record');
    const answer = await inTransaction(pool, async (client) => {
      const { rowCount } = await client.query(
        'DELETE FROM meal_entries WHERE id = $1 AND entry_date = $2',
        [id, date],
      );
      if (!rowCount) throw new HttpError(404, 'Meal record not found');
      return mealsOfDay(client, date);
    });
    res.json(answer);
  });

  return router;
}
