import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { periodsOf } from './contract.js';
import { isRealDate, shiftDay } from './dates.js';
import { type Db, inTransaction, snapshotRead } from './db.js';

export const reportQuery = z.object({
  period: z.enum(['week', 'month', 'weeks12'], {
    error: 'The period must be week, month or weeks12',
  }),
  date: z.string({ error: 'The date is not valid' }).refine(isRealDate, 'The date is not valid'),
});

type Span = { from: string; to: string };

const spanOf = (period: 'week' | 'month' | 'weeks12', date: string) => periodsOf(date)[period];

const datesIn = ({ from, to }: Span) => {
  const dates: string[] = [];
  for (let date = from; date <= to; date = shiftDay(date, 1)) dates.push(date);
  return dates;
};

const rounded = (value: string | null, digits = 0) =>
  value === null ? null : Number(Number(value).toFixed(digits));

// count() and sum() of an integer column are int8, which setInt8Parser already returns as a
// number; avg() is NUMERIC, which stays a string until `rounded`.
type SummaryRow = {
  sleepDays: number;
  sleepAverage: string | null;
  mealDays: number;
  calorieDays: number;
  calorieAverage: string | null;
  drinkRecordedDays: number;
  drinkingDays: number;
  smokingRecordedDays: number;
  smokingDays: number;
  dietDays: number;
  dietKept: number;
  dietNormal: number;
  dietOverate: number;
  sleepCheckDays: number;
  sleepGood: number;
};

// Shared SQL pieces (#195). Only these constant placeholders and column names are put into the
// text, never a value from the request.

/**
 * One row per day with meals from `from` to `to` (the query's placeholders): the day's calories,
 * each entry rounded as the day screen adds them, and whether every entry's calories are known. The
 * summary and the chart both read their days from here, so the average and the bars cannot
 * disagree. The span limit sits inside: Postgres would not push a join's date into the grouped
 * query, and the whole history would be summed on every request.
 */
const mealDaysSql = (from: string, to: string) => `
  SELECT entry_date, sum(round(calories * servings, 2)) AS calories,
    bool_and(calories IS NOT NULL) AS complete
  FROM meal_entries WHERE entry_date BETWEEN ${from} AND ${to}
  GROUP BY entry_date`;

// Every average and rate is over the days that have that record, so a day with nothing recorded
// never pulls an average down. A day of meals counts for calories only when every entry's
// calories are known; days with an unknown entry are counted apart.
const summarySql = `
  WITH sleep AS (
    SELECT count(*) AS "sleepDays", avg(duration_minutes) AS "sleepAverage"
    FROM sleep_records WHERE sleep_date BETWEEN $1 AND $2
  ), meal_days AS (${mealDaysSql('$1', '$2')}
  ), meals AS (
    SELECT count(*) AS "mealDays",
      count(*) FILTER (WHERE complete) AS "calorieDays",
      avg(calories) FILTER (WHERE complete) AS "calorieAverage"
    FROM meal_days
  ), habits AS (
    SELECT count(drank) AS "drinkRecordedDays", count(*) FILTER (WHERE drank) AS "drinkingDays",
      count(smoked) AS "smokingRecordedDays", count(*) FILTER (WHERE smoked) AS "smokingDays"
    FROM day_checks WHERE record_date BETWEEN $1 AND $2
  ), checks AS (
    SELECT count(diet_level) AS "dietDays",
      count(*) FILTER (WHERE diet_level = 'kept') AS "dietKept",
      count(*) FILTER (WHERE diet_level = 'normal') AS "dietNormal",
      count(*) FILTER (WHERE diet_level = 'overate') AS "dietOverate",
      count(sleep_good) AS "sleepCheckDays", count(*) FILTER (WHERE sleep_good) AS "sleepGood"
    FROM day_checks WHERE record_date BETWEEN $1 AND $2
  )
  SELECT * FROM sleep, meals, habits, checks`;

const readSummary = async (db: Db, span: Span) => {
  const { rows } = await db.query<SummaryRow>(summarySql, [span.from, span.to]);
  const row = rows[0];
  return {
    ...span,
    sleep: { days: row.sleepDays, averageMinutes: rounded(row.sleepAverage) },
    calories: {
      days: row.calorieDays,
      incompleteDays: row.mealDays - row.calorieDays,
      average: rounded(row.calorieAverage),
    },
    drinking: { days: row.drinkRecordedDays, drinkingDays: row.drinkingDays },
    smoking: { days: row.smokingRecordedDays, smokingDays: row.smokingDays },
    diet: {
      days: row.dietDays,
      yes: row.dietKept,
      normal: row.dietNormal,
      overate: row.dietOverate,
    },
    sleepGood: { days: row.sleepCheckDays, yes: row.sleepGood },
  };
};

type DayRow = {
  date: string;
  sleepMinutes: number | null;
  calories: string | null;
  drank: boolean | null;
};

// One row per calendar day of the span, so a day without a record is a gap, never a zero.
const readDays = async (db: Db, span: Span) => {
  const { rows } = await db.query<DayRow>(
    `SELECT d.date::text AS date, s.duration_minutes AS "sleepMinutes",
       CASE WHEN m.complete THEN m.calories END AS calories,
       h.drank AS drank
     FROM unnest($1::date[]) AS d(date)
     LEFT JOIN sleep_records s ON s.sleep_date = d.date
     LEFT JOIN (${mealDaysSql('$2', '$3')}) m ON m.entry_date = d.date
     LEFT JOIN day_checks h ON h.record_date = d.date
     ORDER BY d.date`,
    [datesIn(span), span.from, span.to],
  );
  // A day's calories are a NUMERIC sum, shown as a whole number like the summary's average.
  return rows.map((row) => ({ ...row, calories: rounded(row.calories) }));
};

type AfterRow = { drank: boolean; nights: number; average: string | null };

// Sleep is filed under the day of waking, so the night after day D is the sleep dated D + 1.
// Only nights whose previous day's drinking was recorded take part.
const readSleepAfterDrinking = async (db: Db, span: Span) => {
  const { rows } = await db.query<AfterRow>(
    `SELECT h.drank AS drank,
       count(*) AS nights, avg(s.duration_minutes) AS average
     FROM sleep_records s
     JOIN day_checks h ON h.record_date = s.sleep_date - 1 AND h.drank IS NOT NULL
     WHERE s.sleep_date BETWEEN $1 AND $2
     GROUP BY 1`,
    [shiftDay(span.from, 1), shiftDay(span.to, 1)],
  );
  const group = (drank: boolean) => {
    const row = rows.find((each) => each.drank === drank);
    return {
      nights: row?.nights ?? 0,
      averageMinutes: row ? rounded(row.average) : null,
    };
  };
  return { afterDrinking: group(true), afterNoDrinking: group(false) };
};

/** Caffeine above this many mg in a day is the "more" group (about two cups of coffee, #326). */
const highCaffeineMg = 200;

type CaffeineRow = { level: 'none' | 'low' | 'high'; nights: number; average: string | null };

// Like sleep after drinking: caffeine of day D against the sleep dated D + 1 (#326). Only days
// with a caffeine record or a checked water level take part; a day with only a water level is "none".
// A day with neither may just be unrecorded, so it is left out.
const readSleepAfterCaffeine = async (db: Db, span: Span) => {
  const { rows } = await db.query<CaffeineRow>(
    `SELECT CASE WHEN i.caffeine = 0 THEN 'none'
         WHEN i.caffeine <= ${highCaffeineMg} THEN 'low' ELSE 'high' END AS level,
       count(*) AS nights, avg(s.duration_minutes) AS average
     FROM sleep_records s
     JOIN (SELECT d.record_date, coalesce(sum(e.amount), 0) AS caffeine
           FROM (SELECT record_date FROM intake_entries
                 UNION SELECT record_date FROM day_checks WHERE water_level IS NOT NULL) d
           LEFT JOIN intake_entries e ON e.record_date = d.record_date
           WHERE d.record_date BETWEEN $1::date - 1 AND $2::date - 1
           GROUP BY d.record_date) i ON i.record_date = s.sleep_date - 1
     WHERE s.sleep_date BETWEEN $1 AND $2
     GROUP BY 1`,
    [shiftDay(span.from, 1), shiftDay(span.to, 1)],
  );
  const group = (level: CaffeineRow['level']) => {
    const row = rows.find((each) => each.level === level);
    return { nights: row?.nights ?? 0, averageMinutes: row ? rounded(row.average) : null };
  };
  return { none: group('none'), low: group('low'), high: group('high') };
};

type ConditionRow = {
  flag: boolean;
  days: number;
  moodDays: number;
  mood: string | null;
  energyDays: number;
  energy: string | null;
  stressDays: number;
  stress: string | null;
};

// Rows of one comparison: `flag` is the input of the day, joined to the day_checks row `c` that
// holds the condition to compare. Only days with at least one score count.
const conditionSplit = async (db: Db, from: string, to: string, join: string, where: string) => {
  const { rows } = await db.query<ConditionRow>(
    `SELECT x.flag, count(*) AS days,
       count(c.mood) AS "moodDays", avg(c.mood) AS mood,
       count(c.energy) AS "energyDays", avg(c.energy) AS energy,
       count(c.stress) AS "stressDays", avg(c.stress) AS stress
     FROM day_checks c ${join}
     WHERE ${where} AND (c.mood IS NOT NULL OR c.energy IS NOT NULL OR c.stress IS NOT NULL)
     GROUP BY x.flag`,
    [from, to],
  );
  const group = (flag: boolean) => {
    const row = rows.find((each) => each.flag === flag);
    const score = (days: number | undefined, average: string | null | undefined) => ({
      days: days ?? 0,
      average: rounded(average ?? null, 1),
    });
    return {
      days: row?.days ?? 0,
      mood: score(row?.moodDays, row?.mood),
      energy: score(row?.energyDays, row?.energy),
      stress: score(row?.stressDays, row?.stress),
    };
  };
  return { with: group(true), without: group(false) };
};

/** Short sleep: under 6 hours. */
const shortSleepMinutes = 360;

// The condition of the day after each input (#324). A night's sleep is filed under the day of
// waking, so its condition is that same day's; drinking and sugar are of day D, so their
// condition is day D + 1's. Days without the input's own record are left out, never counted as no.
const readConditionAfter = async (db: Db, span: Span) => {
  const next = [shiftDay(span.from, 1), shiftDay(span.to, 1)] as const;
  return {
    shortSleep: await conditionSplit(
      db,
      span.from,
      span.to,
      `JOIN (SELECT sleep_date AS day, duration_minutes < ${shortSleepMinutes} AS flag
             FROM sleep_records) x ON x.day = c.record_date`,
      'c.record_date BETWEEN $1 AND $2',
    ),
    drinking: await conditionSplit(
      db,
      ...next,
      `JOIN (SELECT record_date + 1 AS day, drank AS flag
             FROM day_checks WHERE drank IS NOT NULL) x ON x.day = c.record_date`,
      'c.record_date BETWEEN $1 AND $2',
    ),
    muchSugar: await conditionSplit(
      db,
      ...next,
      `JOIN (SELECT record_date + 1 AS day, much_sugar AS flag
             FROM day_checks WHERE much_sugar IS NOT NULL) x ON x.day = c.record_date`,
      'c.record_date BETWEEN $1 AND $2',
    ),
  };
};

/** Most notes the report lists; the count says how many there were in all. */
const symptomListLimit = 20;

// The symptom notes of the period, newest first (#380). Only the text and its day: a note is the person's own words.
const readSymptoms = async (db: Db, span: Span) => {
  const { rows } = await db.query<{ date: string; note: string; total: number }>(
    `SELECT to_char(note_date, 'YYYY-MM-DD') AS date, note, count(*) OVER () AS total
     FROM symptom_notes WHERE note_date BETWEEN $1 AND $2
     ORDER BY note_date DESC, id DESC LIMIT ${symptomListLimit}`,
    [span.from, span.to],
  );
  return {
    count: rows[0]?.total ?? 0,
    notes: rows.map(({ date, note }) => ({ date, note })),
  };
};

export function reportRouter(pool: Pool) {
  const router = Router();

  router.get('/', async (req, res) => {
    const { period, date } = reportQuery.parse(req.query);
    const current = spanOf(period, date);
    // The period just before this one, compared side by side.
    const previous = spanOf(period, shiftDay(current.from, -1));
    const report = await inTransaction(
      pool,
      async (client) => ({
        period,
        current: await readSummary(client, current),
        previous: await readSummary(client, previous),
        days: await readDays(client, current),
        sleepAfterDrinking: await readSleepAfterDrinking(client, current),
        sleepAfterCaffeine: await readSleepAfterCaffeine(client, current),
        conditionAfter: await readConditionAfter(client, current),
        symptoms: await readSymptoms(client, current),
      }),
      { setup: snapshotRead },
    );
    res.json(report);
  });

  return router;
}
