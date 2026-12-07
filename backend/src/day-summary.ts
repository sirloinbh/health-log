import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { parseDate } from './dates.js';
import { type Db, inTransaction, snapshotRead } from './db.js';
import { oneRow } from './rows.js';

// Which records a day has (#435): meals, body, the daily check and sleep, and how many days in a row have all four.
// It returns yes or no and counts only, never what was written.
//
// The daily check and sleep live in one day_checks row: sleep is its sleep_level, the check is any of its other answers.
const checkAnswered = `(diet_level IS NOT NULL OR water_level IS NOT NULL OR smoked IS NOT NULL OR drank IS NOT NULL
  OR much_sugar IS NOT NULL OR mood IS NOT NULL OR energy IS NOT NULL OR stress IS NOT NULL OR memo IS NOT NULL)`;

// A day is complete when all four exist. The streak counts complete days in a row ending on the day asked about; while
// that day is still incomplete it ends the day before, so a day not finished yet does not break it.
const summarySql = `WITH checks AS (
    SELECT record_date AS date, ${checkAnswered} AS checked, sleep_level IS NOT NULL AS slept FROM day_checks
  ),
  complete AS (
    SELECT c.date FROM checks c
    WHERE c.checked AND c.slept
      AND EXISTS (SELECT 1 FROM meal_entries m WHERE m.entry_date = c.date)
      AND EXISTS (SELECT 1 FROM body_records b WHERE b.record_date = c.date)
  ),
  anchor AS (
    SELECT CASE WHEN EXISTS (SELECT 1 FROM complete WHERE date = $1) THEN $1::date ELSE $1::date - 1 END AS day
  ),
  run AS (
    SELECT (a.day - c.date) AS gap, row_number() OVER (ORDER BY c.date DESC) - 1 AS position
    FROM complete c, anchor a WHERE c.date <= a.day
  )
  SELECT
    EXISTS (SELECT 1 FROM meal_entries WHERE entry_date = $1) AS meals,
    EXISTS (SELECT 1 FROM body_records WHERE record_date = $1) AS body,
    COALESCE((SELECT checked FROM checks WHERE date = $1), false) AS "check",
    COALESCE((SELECT slept FROM checks WHERE date = $1), false) AS sleep,
    (SELECT count(*) FROM run WHERE gap = position) AS streak`;

export const daySummary = z.object({
  date: z.string(),
  records: z.object({
    meals: z.boolean(),
    body: z.boolean(),
    check: z.boolean(),
    sleep: z.boolean(),
  }),
  done: z.number().int(),
  total: z.number().int(),
  streak: z.number().int(),
});

type Row = { meals: boolean; body: boolean; check: boolean; sleep: boolean; streak: number };

const readDaySummary = async (db: Db, date: string) => {
  const { rows } = await db.query<Row>(summarySql, [date]);
  const { meals, body, check, sleep, streak } = oneRow(rows);
  return {
    date,
    records: { meals, body, check, sleep },
    done: [meals, body, check, sleep].filter(Boolean).length,
    total: 4,
    streak,
  };
};

export function daySummaryRouter(pool: Pool) {
  const router = Router();
  router.get('/:date', async (req, res) => {
    const date = parseDate(req.params.date);
    res.json(
      await inTransaction(pool, (client) => readDaySummary(client, date), { setup: snapshotRead }),
    );
  });
  return router;
}
