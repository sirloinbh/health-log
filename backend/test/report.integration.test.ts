import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { Pool } from 'pg';

import { testDatabaseSkip, withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);

// Far from any real record, and from the years other test files clean up, since files run in
// parallel. 1979 has the same calendar as 1990: 1979-04-01 is a Sunday; the week of 04-02 runs to 04-08.
const first = '1979-02-01';
const last = '1979-05-31';

let pool: Pool;

const clean = async () => {
  await pool.query('DELETE FROM meal_entries WHERE entry_date BETWEEN $1 AND $2', [first, last]);
  await pool.query('DELETE FROM day_checks WHERE record_date BETWEEN $1 AND $2', [first, last]);
  await pool.query('DELETE FROM intake_entries WHERE record_date BETWEEN $1 AND $2', [first, last]);
  await pool.query('DELETE FROM body_records WHERE record_date BETWEEN $1 AND $2', [first, last]);
  await pool.query('DELETE FROM goals WHERE effective_from BETWEEN $1 AND $2', [first, last]);
  await pool.query('DELETE FROM symptom_notes WHERE note_date BETWEEN $1 AND $2', [first, last]);
};

before(async () => {
  if (skip) return;
  pool = new Pool({ connectionString: url });
  await clean();
});

after(async () => {
  if (skip) return;
  await clean();
  await pool.end();
});

type Level = 'good' | 'normal' | 'short';

// The sleep level of the night before `date`, on that day's check (it keeps the other answers).
const sleep = (date: string, level: Level) =>
  pool.query(
    `INSERT INTO day_checks (record_date, sleep_level) VALUES ($1, $2)
     ON CONFLICT (user_id, record_date) DO UPDATE SET sleep_level = EXCLUDED.sleep_level`,
    [date, level],
  );

const meal = (date: string, calories: number | null, servings = 1) =>
  pool.query(
    `INSERT INTO meal_entries (entry_date, name, servings, calories)
     VALUES ($1, 'integration-meal', $2, $3)`,
    [date, servings, calories],
  );

// The day's smoking and drinking as the yes/no checks: cigarettes and drinks counts only say
// whether it was yes (more than 0), no (0) or not checked (null).
const habit = async (date: string, cigarettes: number | null, drinks: number | null) => {
  await pool.query(
    `INSERT INTO day_checks (record_date, smoked, drank) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, record_date) DO UPDATE SET smoked = EXCLUDED.smoked, drank = EXCLUDED.drank`,
    [date, cigarettes === null ? null : cigarettes > 0, drinks === null ? null : drinks > 0],
  );
};

// One intake row per amount, in mg of caffeine.
const intake = async (date: string, kind: string, ...amounts: number[]) => {
  for (const amount of amounts) {
    await pool.query('INSERT INTO intake_entries (record_date, kind, amount) VALUES ($1, $2, $3)', [
      date,
      kind,
      amount,
    ]);
  }
};

// A day whose water level was checked, so a day without caffeine still counts as "none".
const waterChecked = (date: string) =>
  pool.query(
    `INSERT INTO day_checks (record_date, water_level) VALUES ($1, 'normal')
     ON CONFLICT (user_id, record_date) DO UPDATE SET water_level = 'normal'`,
    [date],
  );

const check = (
  date: string,
  dietLevel: 'kept' | 'normal' | 'overate' | null,
  sleepLevel: Level | null,
) =>
  pool.query(
    `INSERT INTO day_checks (record_date, diet_level, sleep_level) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, record_date) DO UPDATE SET diet_level = EXCLUDED.diet_level,
       sleep_level = coalesce(EXCLUDED.sleep_level, day_checks.sleep_level)`,
    [date, dietLevel, sleepLevel],
  );

type Summary = {
  from: string;
  to: string;
  calories: { days: number; incompleteDays: number; average: number | null };
  drinking: { days: number; drinkingDays: number };
  smoking: { days: number; smokingDays: number };
  diet: { days: number; yes: number; normal: number; overate: number };
  sleepGood: { days: number; yes: number; normal: number; short: number };
};
type Score = { days: number; average: number | null };
type Group = { days: number; mood: Score; energy: Score; stress: Score };
type Split = { with: Group; without: Group };
type Night = { nights: number; good: number; normal: number; short: number };
type Report = {
  period: string;
  current: Summary;
  previous: Summary;
  days: {
    date: string;
    calories: number | null;
    drank: boolean | null;
    dietLevel: string | null;
    sleepLevel: string | null;
    weightKg: number | null;
  }[];
  calorieGoal: number | null;
  sleepAfterDrinking: { afterDrinking: Night; afterNoDrinking: Night };
  sleepAfterCaffeine: Record<'none' | 'low' | 'high', Night>;
  conditionAfter: Record<'shortSleep' | 'drinking' | 'muchSugar', Split>;
  symptoms: { count: number; notes: { date: string; note: string }[] };
};

const report = async (
  call: Parameters<Parameters<typeof withApi>[1]>[0],
  period: string,
  date: string,
) => {
  const { status, data } = await call(`/api/report?period=${period}&date=${date}`);
  assert.equal(status, 200, JSON.stringify(data));
  return data as unknown as Report;
};

test(
  'a period with nothing recorded has no averages, and every day is a gap',
  { skip },
  async () => {
    await withApi(pool, async (call) => {
      const empty = await report(call, 'week', '1979-02-14');
      assert.deepEqual([empty.current.from, empty.current.to], ['1979-02-12', '1979-02-18']);
      assert.deepEqual(empty.current.sleepGood, { days: 0, yes: 0, normal: 0, short: 0 });
      assert.deepEqual(empty.current.calories, { days: 0, incompleteDays: 0, average: null });
      assert.deepEqual(empty.current.smoking, { days: 0, smokingDays: 0 });
      assert.equal(empty.days.length, 7);
      assert.ok(empty.days.every((day) => day.calories === null && day.drank === null));
    });
  },
);

test('averages are over the days with a record, not over the whole period', { skip }, async (t) => {
  t.after(clean);
  // Monday and Wednesday only, in the week of 1979-04-02.
  await sleep('1979-04-02', 'good');
  await sleep('1979-04-04', 'short');
  await meal('1979-04-02', 500);
  await meal('1979-04-02', 250, 2);
  await meal('1979-04-04', 1500);
  // A day with an entry of unknown calories is counted apart, not averaged as a low day.
  await meal('1979-04-05', 300);
  await meal('1979-04-05', null);
  await habit('1979-04-02', 10, 1);
  await habit('1979-04-03', 0, 0);
  await habit('1979-04-05', null, 2);
  await check('1979-04-02', 'kept', null);
  await check('1979-04-03', 'overate', 'good');
  await pool.query(
    "INSERT INTO body_records (record_date, weight_kg) VALUES ('1979-04-03', 70.25)",
  );
  // A memo alone answers neither check.
  await pool.query("INSERT INTO day_checks (record_date, memo) VALUES ('1979-04-06', 'x')");

  await withApi(pool, async (call) => {
    const week = (await report(call, 'week', '1979-04-05')).current;
    assert.deepEqual(week.calories, { days: 2, incompleteDays: 1, average: 1250 });
    assert.deepEqual(week.drinking, { days: 3, drinkingDays: 2 });
    assert.deepEqual(week.smoking, { days: 2, smokingDays: 1 });
    assert.deepEqual(week.diet, { days: 2, yes: 1, normal: 0, overate: 1 });
    assert.deepEqual(week.sleepGood, { days: 3, yes: 2, normal: 0, short: 1 });

    const { days } = await report(call, 'week', '1979-04-05');
    const none = {
      drank: null,
      dietLevel: null,
      sleepLevel: null,
      weightKg: null,
    };
    assert.deepEqual(days.slice(0, 4), [
      {
        ...none,
        date: '1979-04-02',
        calories: 1000,
        drank: true,
        dietLevel: 'kept',
        sleepLevel: 'good',
      },
      {
        ...none,
        date: '1979-04-03',
        calories: null,
        drank: false,
        dietLevel: 'overate',
        sleepLevel: 'good',
        weightKg: 70.25,
      },
      { ...none, date: '1979-04-04', calories: 1500, sleepLevel: 'short' },
      // Unknown calories leave the day's total unknown, not 300.
      { ...none, date: '1979-04-05', calories: null, drank: true },
    ]);
  });
});

test(
  'the report carries the calorie goal in force on the last day of the period',
  { skip },
  async (t) => {
    t.after(clean);
    await pool.query(
      `INSERT INTO goals (item, effective_from, target) VALUES
       ('calories', '1979-03-01', 1800), ('calories', '1979-04-04', 1600)`,
    );
    await withApi(pool, async (call) => {
      assert.equal((await report(call, 'week', '1979-03-07')).calorieGoal, 1800);
      assert.equal((await report(call, 'week', '1979-04-05')).calorieGoal, 1600);
      assert.equal((await report(call, 'week', '1979-02-01')).calorieGoal, null);
    });
  },
);

test(
  'weeks and months end on Seoul calendar days, and the previous period sits right before',
  { skip },
  async (t) => {
    t.after(clean);
    // Sunday 04-01 closes the week of 03-26; Monday 04-02 opens the next. 03-31 ends March.
    await sleep('1979-03-31', 'short');
    await sleep('1979-04-01', 'normal');
    await sleep('1979-04-02', 'good');
    await sleep('1979-04-30', 'normal');
    await sleep('1979-05-01', 'good');

    await withApi(pool, async (call) => {
      const sunday = await report(call, 'week', '1979-04-01');
      assert.deepEqual([sunday.current.from, sunday.current.to], ['1979-03-26', '1979-04-01']);
      assert.deepEqual(sunday.current.sleepGood, { days: 2, yes: 0, normal: 1, short: 1 });
      assert.deepEqual([sunday.previous.from, sunday.previous.to], ['1979-03-19', '1979-03-25']);
      assert.equal(sunday.previous.sleepGood.days, 0);

      const monday = await report(call, 'week', '1979-04-02');
      assert.deepEqual(monday.current.sleepGood, { days: 1, yes: 1, normal: 0, short: 0 });
      assert.deepEqual(monday.previous.sleepGood, { days: 2, yes: 0, normal: 1, short: 1 });

      const april = await report(call, 'month', '1979-04-15');
      assert.deepEqual([april.current.from, april.current.to], ['1979-04-01', '1979-04-30']);
      assert.deepEqual(april.current.sleepGood, { days: 3, yes: 1, normal: 2, short: 0 });
      assert.deepEqual([april.previous.from, april.previous.to], ['1979-03-01', '1979-03-31']);
      assert.deepEqual(april.previous.sleepGood, { days: 1, yes: 0, normal: 0, short: 1 });
      assert.equal(april.days.length, 30);
    });
  },
);

test(
  'sleep after drinking compares the next night, with the number of nights in each group',
  { skip },
  async (t) => {
    t.after(clean);
    // Drank on 04-02 and 04-04, recorded not drinking on 04-03; 04-05 unrecorded.
    await habit('1979-04-02', null, 1);
    await habit('1979-04-03', null, 0);
    await habit('1979-04-04', null, 2);
    await sleep('1979-04-03', 'short'); // after drinking on 04-02
    await sleep('1979-04-04', 'good'); // after not drinking on 04-03
    await sleep('1979-04-05', 'short'); // after drinking on 04-04
    await sleep('1979-04-06', 'good'); // after an unrecorded day: left out
    // Drinking on Sunday 04-08 is in the week; its night is dated Monday 04-09.
    await habit('1979-04-08', null, 1);
    await sleep('1979-04-09', 'normal');
    // Drinking on the Sunday before belongs to the week before, even though its night is dated
    // Monday 04-02, the first day of this week.
    await habit('1979-04-01', null, 1);
    await sleep('1979-04-02', 'short');

    await withApi(pool, async (call) => {
      const { sleepAfterDrinking } = await report(call, 'week', '1979-04-04');
      assert.deepEqual(sleepAfterDrinking, {
        afterDrinking: { nights: 3, good: 0, normal: 1, short: 2 },
        afterNoDrinking: { nights: 1, good: 1, normal: 0, short: 0 },
      });
    });
  },
);

test(
  'sleep after caffeine groups the next night by none, up to 200 mg and over 200 mg',
  { skip },
  async (t) => {
    t.after(clean);
    await waterChecked('1979-04-02'); // water level only: no caffeine
    await sleep('1979-04-03', 'good');
    await intake('1979-04-03', 'coffee', 95, 95); // 190 mg
    await sleep('1979-04-04', 'normal');
    await intake('1979-04-04', 'tea', 40, 40, 40, 40, 40); // exactly 200 mg: still "up to 200"
    await sleep('1979-04-05', 'normal');
    await intake('1979-04-05', 'coffee', 95, 95);
    await intake('1979-04-05', 'energy', 80); // 270 mg
    await sleep('1979-04-06', 'short');
    await sleep('1979-04-07', 'good'); // after 04-06, which has no intake record: left out
    await intake('1979-04-08', 'other_caffeine', 50); // Sunday; its night is Monday 04-09
    await sleep('1979-04-09', 'good');
    // Caffeine on the Sunday before belongs to the week before, though its night is 04-02.
    await intake('1979-04-01', 'coffee', 95, 95, 95);
    await sleep('1979-04-02', 'short');
    // A day with caffeine but no sleep the next night adds nothing.
    await intake('1979-04-07', 'coffee', 95);

    await withApi(pool, async (call) => {
      const { sleepAfterCaffeine } = await report(call, 'week', '1979-04-04');
      assert.deepEqual(sleepAfterCaffeine, {
        none: { nights: 1, good: 1, normal: 0, short: 0 },
        low: { nights: 3, good: 1, normal: 2, short: 0 },
        high: { nights: 1, good: 0, normal: 0, short: 1 },
      });
    });
  },
);

test('the previous period is summed the same way as the current one', { skip }, async (t) => {
  t.after(clean);
  // The week before the week of 1979-04-02.
  await meal('1979-03-27', 1200);
  await meal('1979-03-28', 800);
  await meal('1979-03-29', null);
  await habit('1979-03-27', 4, 1);
  await habit('1979-03-28', 2, 0);
  await check('1979-03-27', 'kept', 'short');
  await check('1979-03-28', 'normal', null);

  await withApi(pool, async (call) => {
    const { previous } = await report(call, 'week', '1979-04-04');
    assert.deepEqual([previous.from, previous.to], ['1979-03-26', '1979-04-01']);
    assert.deepEqual(previous.calories, { days: 2, incompleteDays: 1, average: 1000 });
    assert.deepEqual(previous.drinking, { days: 2, drinkingDays: 1 });
    assert.deepEqual(previous.smoking, { days: 2, smokingDays: 2 });
    assert.deepEqual(previous.diet, { days: 2, yes: 1, normal: 1, overate: 0 });
    assert.deepEqual(previous.sleepGood, { days: 1, yes: 0, normal: 0, short: 1 });
  });
});

// #195: the summary and the chart read their days from one SQL piece, so they cannot disagree.
test(
  'the calorie average is the mean of the chart days, and the drinking days match too',
  { skip },
  async (t) => {
    t.after(clean);
    // The week of Monday 1979-05-07.
    await meal('1979-05-07', 200, 1.5);
    await meal('1979-05-07', 123.45, 2);
    await meal('1979-05-08', 333.33, 3);
    // An unknown entry leaves the day out of both the average and the chart.
    await meal('1979-05-09', 500);
    await meal('1979-05-09', null);
    // A known zero is a day, not a gap.
    await meal('1979-05-11', 0);
    await habit('1979-05-07', null, 2);
    await habit('1979-05-08', null, 0);
    await habit('1979-05-11', null, 1);

    await withApi(pool, async (call) => {
      const { current, days } = await report(call, 'week', '1979-05-07');
      const charted = days.flatMap((day) => (day.calories === null ? [] : [day.calories]));
      assert.deepEqual(charted, [547, 1000, 0]);
      assert.equal(current.calories.days, charted.length);
      assert.equal(current.calories.incompleteDays, 1);
      const mean = charted.reduce((sum, value) => sum + value, 0) / charted.length;
      assert.equal(current.calories.average, Math.round(mean));
      assert.equal(current.calories.average, 516);

      assert.equal(current.drinking.drinkingDays, days.filter((day) => day.drank).length);
      assert.equal(current.drinking.days, days.filter((day) => day.drank !== null).length);
    });
  },
);

const score = (date: string, mood: number | null, energy: number | null, stress: number | null) =>
  pool.query(
    `INSERT INTO day_checks (record_date, mood, energy, stress) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, record_date) DO UPDATE
       SET mood = EXCLUDED.mood, energy = EXCLUDED.energy, stress = EXCLUDED.stress`,
    [date, mood, energy, stress],
  );

test(
  'next-day condition is averaged by sleep, drinking and sugar, over the days that have a score',
  { skip },
  async (t) => {
    t.after(clean);
    // The week of Monday 1979-04-02.
    // Sleep is filed under the waking day, and its condition is that same day's.
    await sleep('1979-04-02', 'short');
    await sleep('1979-04-03', 'normal'); // only "short" counts as short sleep
    await sleep('1979-04-04', 'good');
    await score('1979-04-02', 2, 2, 5);
    await score('1979-04-03', 4, null, 3);
    await score('1979-04-04', 5, 4, 1);
    // Drinking on 04-02 and 04-04, none recorded on 04-03; the condition is the next day's.
    await habit('1979-04-02', null, 1);
    await habit('1979-04-03', null, 0);
    await habit('1979-04-04', null, 2);
    // A lot of sugar on 04-02 only; 04-03 and 04-04 are checked "no".
    await pool.query(
      `UPDATE day_checks SET much_sugar = (record_date = '1979-04-02')
       WHERE record_date IN ('1979-04-02', '1979-04-03', '1979-04-04')`,
    );
    // A day with only a diet check carries no score and is not counted.
    await check('1979-04-05', 'kept', null);

    await withApi(pool, async (call) => {
      const { conditionAfter } = await report(call, 'week', '1979-04-04');
      assert.deepEqual(conditionAfter.shortSleep.with, {
        days: 1,
        mood: { days: 1, average: 2 },
        energy: { days: 1, average: 2 },
        stress: { days: 1, average: 5 },
      });
      assert.deepEqual(conditionAfter.shortSleep.without, {
        days: 2,
        mood: { days: 2, average: 4.5 },
        energy: { days: 1, average: 4 },
        stress: { days: 2, average: 2 },
      });
      // Drank on 04-02 (condition 04-03) and 04-04 (condition 04-05, no score): one day with.
      assert.equal(conditionAfter.drinking.with.days, 1);
      assert.deepEqual(conditionAfter.drinking.with.mood, { days: 1, average: 4 });
      // No drinking recorded on 04-03, whose next day 04-04 has a score.
      assert.equal(conditionAfter.drinking.without.days, 1);
      assert.deepEqual(conditionAfter.drinking.without.mood, { days: 1, average: 5 });
      // Sugar on 04-02 -> 04-03's score; no sugar on 04-03 -> 04-04's score.
      assert.deepEqual(conditionAfter.muchSugar.with.mood, { days: 1, average: 4 });
      assert.deepEqual(conditionAfter.muchSugar.without.mood, { days: 1, average: 5 });
    });
  },
);

test('a period with no scores has empty condition groups', { skip }, async () => {
  await withApi(pool, async (call) => {
    const { conditionAfter } = await report(call, 'week', '1979-02-14');
    const empty = {
      days: 0,
      mood: { days: 0, average: null },
      energy: { days: 0, average: null },
      stress: { days: 0, average: null },
    };
    for (const split of Object.values(conditionAfter)) {
      assert.deepEqual(split, { with: empty, without: empty });
    }
  });
});

test(
  'the report lists the symptom notes of the period, newest first, with their count',
  { skip },
  async () => {
    await pool.query(
      `INSERT INTO symptom_notes (note_date, note) VALUES
     ('1979-02-12', 'made-up older'), ('1979-02-14', 'made-up first'), ('1979-02-14', 'made-up second'),
     ('1979-03-20', 'made-up outside')`,
    );
    await withApi(pool, async (call) => {
      const { symptoms } = await report(call, 'week', '1979-02-14');
      assert.equal(symptoms.count, 3);
      assert.deepEqual(symptoms.notes, [
        { date: '1979-02-14', note: 'made-up second' },
        { date: '1979-02-14', note: 'made-up first' },
        { date: '1979-02-12', note: 'made-up older' },
      ]);
      assert.deepEqual((await report(call, 'week', '1979-05-02')).symptoms, {
        count: 0,
        notes: [],
      });
    });
  },
);
