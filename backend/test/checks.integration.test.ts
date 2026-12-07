import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { Pool } from 'pg';

import { testDatabaseSkip, withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);

// Far from any real record. 1990-04-01 is a Sunday and 1990-04-30 a Monday.
const first = '1990-03-01';
const last = '1990-05-31';

let pool: Pool;

const clean = () =>
  pool.query('DELETE FROM day_checks WHERE record_date BETWEEN $1 AND $2', [first, last]);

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

type Rate = { days: number; yes: number };
type DietRate = Rate & { normal: number; overate: number };
type WaterRate = Rate & { normal: number; little: number };
type SleepRate = { days: number; yes: number; normal: number; short: number };

type Day = {
  record: {
    date: string;
    dietLevel: string | null;
    waterLevel: string | null;
    smoked: boolean | null;
    drank: boolean | null;
    muchSugar: boolean | null;
    sleepLevel: string | null;
    mood: number | null;
    energy: number | null;
    stress: number | null;
    memo: string | null;
  } | null;
  week: {
    from: string;
    to: string;
    diet: DietRate;
    water: WaterRate;
    smoked: Rate;
    drank: Rate;
    sugar: Rate;
    sleep: SleepRate;
  };
  month: {
    from: string;
    to: string;
    diet: DietRate;
    water: WaterRate;
    smoked: Rate;
    drank: Rate;
    sugar: Rate;
    sleep: SleepRate;
  };
};

type Call = Parameters<Parameters<typeof withApi>[1]>[0];

const put = async (call: Call, date: string, body: unknown) => {
  const { status, data } = await call(`/api/checks/${date}`, { method: 'PUT', body });
  assert.equal(status, 200, JSON.stringify(data));
  return data as unknown as Day;
};

test('a day with no check has no record and nothing counted', { skip }, async () => {
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/checks/1990-03-05');
    assert.equal(status, 200);
    const day = data as unknown as Day;
    assert.equal(day.record, null);
    assert.deepEqual(day.week.diet, { days: 0, yes: 0, normal: 0, overate: 0 });
    assert.deepEqual(day.week.sleep, { days: 0, yes: 0, normal: 0, short: 0 });
  });
});

test(
  'an unchecked item is not a no, and each rate counts only its own answered days',
  { skip },
  async (t) => {
    t.after(clean);
    await withApi(pool, async (call) => {
      // Monday to Wednesday of one week.
      await put(call, '1990-03-05', { dietLevel: 'kept', sleepLevel: 'short' });
      // Diet only: sleep stays unchecked.
      await put(call, '1990-03-06', { dietLevel: 'overate' });
      // A memo alone checks nothing.
      const memoOnly = await put(call, '1990-03-07', { memo: '  회식  ' });
      assert.deepEqual(memoOnly.record, {
        date: '1990-03-07',
        dietLevel: null,
        waterLevel: null,
        smoked: null,
        drank: null,
        muchSugar: null,
        sleepLevel: null,
        mood: null,
        energy: null,
        stress: null,
        memo: '회식',
      });
      // Diet answered twice, one yes; sleep answered once, no yes.
      assert.deepEqual(memoOnly.week.diet, { days: 2, yes: 1, normal: 0, overate: 1 });
      assert.deepEqual(memoOnly.week.sleep, { days: 1, yes: 0, normal: 0, short: 1 });
    });
  },
);

test('saving again replaces every field, a cleared one included', { skip }, async (t) => {
  t.after(clean);
  await withApi(pool, async (call) => {
    await put(call, '1990-03-12', { dietLevel: 'kept', sleepLevel: 'good', memo: '좋음' });
    const again = await put(call, '1990-03-12', { sleepLevel: 'short' });
    assert.deepEqual(again.record, {
      date: '1990-03-12',
      dietLevel: null,
      waterLevel: null,
      smoked: null,
      drank: null,
      muchSugar: null,
      sleepLevel: 'short',
      mood: null,
      energy: null,
      stress: null,
      memo: null,
    });
    assert.deepEqual(again.week.diet, { days: 0, yes: 0, normal: 0, overate: 0 });
    assert.deepEqual(again.week.sleep, { days: 1, yes: 0, normal: 0, short: 1 });
  });
});

test('weekly and monthly rates stop at their boundaries', { skip }, async (t) => {
  t.after(clean);
  await withApi(pool, async (call) => {
    await put(call, '1990-03-31', { dietLevel: 'kept', sleepLevel: 'good' });
    await put(call, '1990-04-01', { dietLevel: 'overate', sleepLevel: 'good' });
    await put(call, '1990-04-02', { dietLevel: 'kept' });
    await put(call, '1990-04-30', { dietLevel: 'kept', sleepLevel: 'short' });
    await put(call, '1990-05-01', { dietLevel: 'overate', sleepLevel: 'short' });

    const sunday = (await call('/api/checks/1990-04-01')).data as unknown as Day;
    assert.deepEqual([sunday.week.from, sunday.week.to], ['1990-03-26', '1990-04-01']);
    assert.deepEqual(sunday.week.diet, { days: 2, yes: 1, normal: 0, overate: 1 });
    assert.deepEqual(sunday.week.sleep, { days: 2, yes: 2, normal: 0, short: 0 });
    assert.deepEqual([sunday.month.from, sunday.month.to], ['1990-04-01', '1990-04-30']);
    assert.deepEqual(sunday.month.diet, { days: 3, yes: 2, normal: 0, overate: 1 });
    assert.deepEqual(sunday.month.sleep, { days: 2, yes: 1, normal: 0, short: 1 });

    const monday = (await call('/api/checks/1990-04-02')).data as unknown as Day;
    assert.deepEqual(monday.week.diet, { days: 1, yes: 1, normal: 0, overate: 0 });
    assert.deepEqual(monday.week.sleep, { days: 0, yes: 0, normal: 0, short: 0 });

    // 04-30 is a Monday whose week runs into May; the month does not.
    const lastOfApril = (await call('/api/checks/1990-04-30')).data as unknown as Day;
    assert.deepEqual(lastOfApril.week.diet, { days: 2, yes: 1, normal: 0, overate: 1 });
    assert.deepEqual(lastOfApril.month.diet, { days: 3, yes: 2, normal: 0, overate: 1 });
  });
});

test(
  'water is judged in three levels and counted per level, unchecked days apart',
  { skip },
  async (t) => {
    t.after(clean);
    await withApi(pool, async (call) => {
      await put(call, '1990-05-07', { waterLevel: 'enough' });
      await put(call, '1990-05-08', { waterLevel: 'little', dietLevel: 'kept' });
      await put(call, '1990-05-09', { waterLevel: 'little' });
      const day = await put(call, '1990-05-10', { dietLevel: 'normal' });
      assert.equal(day.record?.waterLevel, null);
      assert.deepEqual(day.week.water, { days: 3, yes: 1, normal: 0, little: 2 });
      const saved = (await call('/api/checks/1990-05-07')).data as unknown as Day;
      assert.equal(saved.record?.waterLevel, 'enough');
    });
  },
);

test(
  'smoked, drank and lots of sugar are yes/no checks counted per answered day',
  { skip },
  async (t) => {
    t.after(clean);
    await withApi(pool, async (call) => {
      await put(call, '1990-06-04', { smoked: true, drank: false, muchSugar: true });
      await put(call, '1990-06-05', { smoked: false, drank: true });
      // Only the sugar answer: smoking and drinking stay unchecked, not "no".
      await put(call, '1990-06-06', { muchSugar: false });
      const day = await put(call, '1990-06-07', { memo: 'nothing checked' });
      assert.deepEqual(day.week.smoked, { days: 2, yes: 1 });
      assert.deepEqual(day.week.drank, { days: 2, yes: 1 });
      assert.deepEqual(day.week.sugar, { days: 2, yes: 1 });
      const saved = (await call('/api/checks/1990-06-04')).data as unknown as Day;
      assert.deepEqual(
        [saved.record?.smoked, saved.record?.drank, saved.record?.muchSugar],
        [true, false, true],
      );
      const unchecked = (await call('/api/checks/1990-06-06')).data as unknown as Day;
      assert.deepEqual(
        [unchecked.record?.smoked, unchecked.record?.drank, unchecked.record?.muchSugar],
        [null, null, false],
      );
    });
  },
);

test('deleting a day removes its check, and a second delete answers 404', { skip }, async (t) => {
  t.after(clean);
  await withApi(pool, async (call) => {
    await put(call, '1990-03-20', { dietLevel: 'kept' });
    assert.equal((await call('/api/checks/1990-03-20', { method: 'DELETE' })).status, 204);
    const day = (await call('/api/checks/1990-03-20')).data as unknown as Day;
    assert.equal(day.record, null);
    assert.deepEqual(day.week.diet, { days: 0, yes: 0, normal: 0, overate: 0 });
    assert.equal((await call('/api/checks/1990-03-20', { method: 'DELETE' })).status, 404);
  });
});

test('the database refuses rows the API would never write', { skip }, async (t) => {
  t.after(clean);
  await assert.rejects(pool.query("INSERT INTO day_checks (record_date) VALUES ('1990-03-22')"));
  await assert.rejects(
    pool.query("INSERT INTO day_checks (record_date, memo) VALUES ('1990-03-22', '')"),
  );
  await assert.rejects(
    pool.query(
      "INSERT INTO day_checks (record_date, memo) VALUES ('1990-03-22', repeat('a', 201))",
    ),
  );
});

test(
  'a memo of exactly 200 characters is kept, and spaces around it do not count',
  { skip },
  async (t) => {
    t.after(clean);
    await withApi(pool, async (call) => {
      const full = '가'.repeat(200);
      const day = await put(call, '1990-03-26', { memo: `  ${full}  ` });
      assert.equal(day.record?.memo, full);
      const { status } = await call('/api/checks/1990-03-26', {
        method: 'PUT',
        body: { memo: `${full}가` },
      });
      assert.equal(status, 400);
    });
    // The database takes the same 200 the API lets through.
    await pool.query(
      "INSERT INTO day_checks (record_date, memo) VALUES ('1990-03-27', repeat('a', 200))",
    );
  },
);

test(
  'scores are saved, changed and cleared per date, and a scores-only day is kept',
  { skip },
  async (t) => {
    t.after(clean);
    await withApi(pool, async (call) => {
      const first = await put(call, '1990-03-22', { mood: 4, energy: 2, stress: 5 });
      assert.deepEqual([first.record?.mood, first.record?.energy, first.record?.stress], [4, 2, 5]);
      // One score alone is enough, and the others read back as not rated.
      const second = await put(call, '1990-03-22', { energy: 1 });
      assert.deepEqual(
        [second.record?.mood, second.record?.energy, second.record?.stress],
        [null, 1, null],
      );
      // Clearing the only value left is refused: there would be nothing to keep.
      const { status } = await call('/api/checks/1990-03-22', {
        method: 'PUT',
        body: { energy: null },
      });
      assert.equal(status, 400);
    });
  },
);

test('the database refuses a score outside 1 to 5', { skip }, async (t) => {
  t.after(clean);
  for (const value of [0, 6]) {
    await assert.rejects(
      pool.query('INSERT INTO day_checks (record_date, mood) VALUES ($1, $2)', [
        '1990-03-23',
        value,
      ]),
      /day_checks_mood_check/,
    );
  }
});
