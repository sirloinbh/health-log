import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { maxAmount, periodsOf } from './contract.js';
import { parseDate } from './dates.js';
import { type Db, inTransaction, snapshotRead } from './db.js';
import { hasTwoDecimalsAtMost, optionalNumber } from './numbers.js';
import { fingerprintOf, oncePerKey, requestKeyOf } from './request-keys.js';
import { HttpError, parseId } from './standard/http.js';
import { charCount } from './text.js';

const nutrients = ['calories', 'carbs', 'protein', 'fat', 'sugars', 'sodium'] as const;

/** How many servings: the same rule for a meal entry and a combo item. */
export const servingsInput = z
  .number({ error: 'The quantity must be a number' })
  .positive('The quantity must be greater than 0')
  .max(999, 'The quantity is too large')
  .refine(hasTwoDecimalsAtMost, 'The quantity can have at most 2 decimal places');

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
      // Typed-in food only: a stored food brings its own mark.
      isJunk: z.boolean({ error: 'The junk food flag is not valid' }).optional(),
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

type Nutrient = (typeof nutrients)[number];

// Each row is one entry under its API names, plus the day's totals in the window columns.
// NUMERIC columns are strings; ids and counts are int8, which setInt8Parser returns as numbers.
type DayRow = {
  id: number;
  foodId: number | null;
  name: string;
  brand: string | null;
  servings: string;
  servingSize: string | null;
  servingUnit: string | null;
  isJunk: boolean;
} & Record<Nutrient | `${Nutrient}Total`, string | null> &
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
const daySql = `WITH eaten AS (
    SELECT id, food_id AS "foodId", name, brand, servings, serving_size AS "servingSize",
      serving_unit AS "servingUnit", is_junk AS "isJunk", ${eaten}
    FROM meal_entries WHERE entry_date = $1
  )
  SELECT *, ${totals} FROM eaten ORDER BY id`;

// Picks the entry's own columns out of a row that also carries the day's totals.
const toEntry = (row: DayRow) => ({
  id: row.id,
  foodId: row.foodId,
  name: row.name,
  brand: row.brand,
  servings: Number(row.servings),
  servingSize: optionalNumber(row.servingSize),
  servingUnit: row.servingUnit,
  isJunk: row.isJunk,
  ...Object.fromEntries(nutrients.map((key) => [key, optionalNumber(row[key])])),
});

// A day with no rows has no totals to read: no value, and nothing missing.
const toTotals = (row: DayRow | undefined) =>
  Object.fromEntries(
    nutrients.map((key) => [
      key,
      {
        value: row ? optionalNumber(row[`${key}Total`]) : null,
        missing: row ? row[`${key}Missing`] : 0,
      },
    ]),
  );

type JunkRow = { times: number; days: number; calories: string | null; caloriesMissing: number };

// Junk food of a period (#38): each entry is one time eaten, whatever its servings, and a day with
// several counts once among the days. Calories add up the entries as recorded, like a day's totals.
const junkSql = `SELECT count(*) AS times, count(DISTINCT entry_date) AS days,
    sum(round(calories * servings, 2)) AS calories,
    count(*) FILTER (WHERE calories IS NULL) AS "caloriesMissing"
  FROM meal_entries WHERE is_junk AND entry_date BETWEEN $1 AND $2`;

const junkOf = async (db: Db, period: { from: string; to: string }) => {
  const { rows } = await db.query<JunkRow>(junkSql, [period.from, period.to]);
  const { times, days, calories, caloriesMissing } = rows[0];
  return {
    ...period,
    times,
    days,
    calories: { value: optionalNumber(calories), missing: caloriesMissing },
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

export function mealsRouter(pool: Pool) {
  const router = Router();

  // The last few different items eaten on any day, newest first, for one-tap suggestions. Names
  // match without regard to case; the newest spelling is the one shown. Before '/:date' so that
  // "recent" is not read as a date.
  router.get('/recent', async (_req, res) => {
    const { rows } = await pool.query<{ name: string }>(
      `SELECT name FROM (
         SELECT DISTINCT ON (lower(name)) id, name FROM meal_entries ORDER BY lower(name), id DESC
       ) latest ORDER BY id DESC LIMIT ${recentItemLimit}`,
    );
    res.json({ items: rows.map(({ name }) => ({ name })) });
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
    const answer = await inTransaction(pool, (client) =>
      oncePerKey(client, key, fingerprintOf(req, entry), async () => {
        if (entry.foodId !== undefined) {
          const { rowCount } = await client.query(
            `INSERT INTO meal_entries (entry_date, servings, food_id, name, brand, serving_size,
             serving_unit, calories, carbs, protein, fat, sugars, sodium, is_junk)
           SELECT $1, $2, id, name, brand, serving_size, serving_unit, calories, carbs, protein,
             fat, sugars, sodium, is_junk
           FROM foods WHERE id = $3`,
            [date, entry.servings, entry.foodId],
          );
          if (!rowCount) throw new HttpError(404, 'Food not found');
        } else {
          await client.query(
            `INSERT INTO meal_entries (entry_date, servings, name, calories, is_junk)
           VALUES ($1, $2, $3, $4, $5)`,
            [date, entry.servings, entry.name, entry.calories ?? null, entry.isJunk ?? false],
          );
        }
        return mealsOfDay(client, date);
      }),
    );
    res.status(201).json(answer);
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
