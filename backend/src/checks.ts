import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { periodsOf } from './contract.js';
import { parseDate } from './dates.js';
import { type Db, inTransaction, snapshotRead } from './db.js';
import { oneRow } from './rows.js';
import { HttpError } from './standard/http.js';
import { charCount } from './text.js';

// null: not checked. Never read as false.
const check = (label: string) =>
  z
    .boolean({ error: `${label} must be either yes or no` })
    .nullable()
    .default(null);

// null: not checked. Never read as a bad day.
const dietLevel = z
  .enum(['kept', 'normal', 'overate'], { error: 'Diet must be kept, normal or overate' })
  .nullable()
  .default(null);

// null: not checked. Never read as a bad day.
const waterLevel = z
  .enum(['enough', 'normal', 'little'], { error: 'Water must be enough, normal or little' })
  .nullable()
  .default(null);

// null: not checked. Never read as a bad night.
const sleepLevel = z
  .enum(['good', 'normal', 'short'], { error: 'Sleep must be good, normal or short' })
  .nullable()
  .default(null);

// null: not rated. 1 to 5 whole numbers only.
const score = (label: string) =>
  z
    .number({ error: `${label} must be a whole number from 1 to 5` })
    .int({ error: `${label} must be a whole number from 1 to 5` })
    .min(1, { error: `${label} must be a whole number from 1 to 5` })
    .max(5, { error: `${label} must be a whole number from 1 to 5` })
    .nullable()
    .default(null);

export const checkInput = z
  .object(
    {
      dietLevel,
      waterLevel,
      smoked: check('Smoked'),
      drank: check('Drank alcohol'),
      muchSugar: check('Lots of sugar'),
      sleepLevel,
      mood: score('Mood'),
      energy: score('Energy'),
      stress: score('Stress'),
      memo: z
        .string({ error: 'The note is not valid' })
        .trim()
        // Counted as the database's char_length does, so 200 emoji fit as the screen says.
        // U+0000 is refused for every request by rejectNul in app.ts.
        .refine((value) => charCount(value) <= 200, 'The note must be 200 characters or fewer')
        .nullable()
        .default(null)
        .transform((value) => value || null),
    },
    { error: 'The request body is not valid' },
  )
  .superRefine((input, ctx) => {
    if (Object.values(input).every((value) => value === null)) {
      ctx.addIssue({ code: 'custom', message: 'Enter at least one check, score or note' });
    }
  });

type CheckRecord = {
  date: string;
  dietLevel: 'kept' | 'normal' | 'overate' | null;
  waterLevel: 'enough' | 'normal' | 'little' | null;
  smoked: boolean | null;
  drank: boolean | null;
  muchSugar: boolean | null;
  sleepLevel: 'good' | 'normal' | 'short' | null;
  mood: number | null;
  energy: number | null;
  stress: number | null;
  memo: string | null;
};

// count() is int8, which setInt8Parser already returns as a number.
type Summary = {
  dietDays: number;
  dietKept: number;
  dietNormal: number;
  dietOverate: number;
  waterDays: number;
  waterEnough: number;
  waterNormal: number;
  waterLittle: number;
  smokedDays: number;
  smokedYes: number;
  drankDays: number;
  drankYes: number;
  sugarDays: number;
  sugarYes: number;
  sleepDays: number;
  sleepGood: number;
  sleepNormal: number;
  sleepShort: number;
};

const readSummary = async (db: Db, { from, to }: { from: string; to: string }) => {
  // Each check counts only the days it was answered, so an unchecked day lowers no rate.
  const { rows } = await db.query<Summary>(
    `SELECT
       count(diet_level) AS "dietDays",
       count(*) FILTER (WHERE diet_level = 'kept') AS "dietKept",
       count(*) FILTER (WHERE diet_level = 'normal') AS "dietNormal",
       count(*) FILTER (WHERE diet_level = 'overate') AS "dietOverate",
       count(water_level) AS "waterDays",
       count(*) FILTER (WHERE water_level = 'enough') AS "waterEnough",
       count(*) FILTER (WHERE water_level = 'normal') AS "waterNormal",
       count(*) FILTER (WHERE water_level = 'little') AS "waterLittle",
       count(smoked) AS "smokedDays",
       count(*) FILTER (WHERE smoked) AS "smokedYes",
       count(drank) AS "drankDays",
       count(*) FILTER (WHERE drank) AS "drankYes",
       count(much_sugar) AS "sugarDays",
       count(*) FILTER (WHERE much_sugar) AS "sugarYes",
       count(sleep_level) AS "sleepDays",
       count(*) FILTER (WHERE sleep_level = 'good') AS "sleepGood",
       count(*) FILTER (WHERE sleep_level = 'normal') AS "sleepNormal",
       count(*) FILTER (WHERE sleep_level = 'short') AS "sleepShort"
     FROM day_checks WHERE record_date BETWEEN $1 AND $2`,
    [from, to],
  );
  const row = oneRow(rows);
  return {
    from,
    to,
    diet: {
      days: row.dietDays,
      yes: row.dietKept,
      normal: row.dietNormal,
      overate: row.dietOverate,
    },
    water: {
      days: row.waterDays,
      yes: row.waterEnough,
      normal: row.waterNormal,
      little: row.waterLittle,
    },
    smoked: { days: row.smokedDays, yes: row.smokedYes },
    drank: { days: row.drankDays, yes: row.drankYes },
    sugar: { days: row.sugarDays, yes: row.sugarYes },
    sleep: {
      days: row.sleepDays,
      yes: row.sleepGood,
      normal: row.sleepNormal,
      short: row.sleepShort,
    },
  };
};

const readDay = async (db: Db, date: string) => {
  const { week, month } = periodsOf(date);
  const { rows } = await db.query<CheckRecord>(
    `SELECT record_date AS date, diet_level AS "dietLevel", water_level AS "waterLevel", smoked, drank,
            much_sugar AS "muchSugar", sleep_level AS "sleepLevel",
            mood, energy, stress, memo
     FROM day_checks WHERE record_date = $1`,
    [date],
  );
  return {
    record: rows[0] ?? null,
    week: await readSummary(db, week),
    month: await readSummary(db, month),
  };
};

export function checksRouter(pool: Pool) {
  const router = Router();

  router.get('/:date', async (req, res) => {
    const date = parseDate(req.params.date);
    // One snapshot for the record and both rates.
    res.json(await inTransaction(pool, (client) => readDay(client, date), { setup: snapshotRead }));
  });

  router.put('/:date', async (req, res) => {
    const date = parseDate(req.params.date);
    const input = checkInput.parse(req.body);
    // The save and the rates it answers with succeed together.
    const day = await inTransaction(pool, async (client) => {
      await client.query(
        `INSERT INTO day_checks (record_date, diet_level, water_level, smoked, drank, much_sugar, sleep_level,
           mood, energy, stress, memo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (user_id, record_date) DO UPDATE SET
           diet_level = EXCLUDED.diet_level,
           water_level = EXCLUDED.water_level,
           smoked = EXCLUDED.smoked,
           drank = EXCLUDED.drank,
           much_sugar = EXCLUDED.much_sugar,
           sleep_level = EXCLUDED.sleep_level,
           mood = EXCLUDED.mood,
           energy = EXCLUDED.energy,
           stress = EXCLUDED.stress,
           memo = EXCLUDED.memo,
           updated_at = now()`,
        [
          date,
          input.dietLevel,
          input.waterLevel,
          input.smoked,
          input.drank,
          input.muchSugar,
          input.sleepLevel,
          input.mood,
          input.energy,
          input.stress,
          input.memo,
        ],
      );
      return readDay(client, date);
    });
    res.json(day);
  });

  router.delete('/:date', async (req, res) => {
    const date = parseDate(req.params.date);
    const { rowCount } = await pool.query('DELETE FROM day_checks WHERE record_date = $1', [date]);
    if (!rowCount) throw new HttpError(404, 'Daily check not found');
    res.status(204).end();
  });

  return router;
}
