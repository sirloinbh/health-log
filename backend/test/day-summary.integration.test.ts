import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { Pool } from 'pg';

import { operations } from '../src/openapi.js';
import { testDatabaseSkip, withApi } from './helpers.js';
import { expectResponse } from './standard/response.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);

// Far from any real record.
const first = '1990-06-01';
const last = '1990-06-30';

let pool: Pool;

const clean = async () => {
  await pool.query('DELETE FROM meal_entries WHERE entry_date BETWEEN $1 AND $2', [first, last]);
  await pool.query('DELETE FROM body_records WHERE record_date BETWEEN $1 AND $2', [first, last]);
  await pool.query('DELETE FROM day_checks WHERE record_date BETWEEN $1 AND $2', [first, last]);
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

type Summary = {
  date: string;
  records: { meals: boolean; body: boolean; check: boolean; sleep: boolean };
  done: number;
  total: number;
  streak: number;
};

type Call = Parameters<Parameters<typeof withApi>[1]>[0];

const fillDay = async (call: Call, date: string, parts: string[]) => {
  if (parts.includes('meals')) {
    await call(`/api/meals/${date}`, {
      method: 'POST',
      body: { servings: 1, name: 'made-up soup', calories: 100 },
    });
  }
  if (parts.includes('body'))
    await call(`/api/body/${date}`, { method: 'PUT', body: { weightKg: 70 } });
  // One PUT replaces the day's whole check row, so the check and sleep answers go together.
  const answers = {
    ...(parts.includes('check') ? { dietLevel: 'kept' } : {}),
    ...(parts.includes('sleep') ? { sleepLevel: 'good' } : {}),
  };
  if (Object.keys(answers).length > 0) {
    await call(`/api/checks/${date}`, { method: 'PUT', body: answers });
  }
};

const read = async (call: Call, date: string) => {
  const { status, data } = await call(`/api/day-summary/${date}`);
  expectResponse(operations, 'GET /api/day-summary/:date', { status, data });
  return data as unknown as Summary;
};

test('an empty day has nothing done and no streak', { skip }, async () => {
  await withApi(pool, async (call) => {
    const day = await read(call, '1990-06-01');
    assert.deepEqual(day.records, { meals: false, body: false, check: false, sleep: false });
    assert.equal(day.done, 0);
    assert.equal(day.total, 4);
    assert.equal(day.streak, 0);
  });
});

test('each record kind is found on its day only', { skip }, async () => {
  await withApi(pool, async (call) => {
    await call('/api/meals/1990-06-02', {
      method: 'POST',
      body: { servings: 1, name: 'made-up soup', calories: 100 },
    });
    await call('/api/body/1990-06-03', { method: 'PUT', body: { weightKg: 70 } });
    await call('/api/checks/1990-06-04', { method: 'PUT', body: { dietLevel: 'kept' } });
    await call('/api/checks/1990-06-05', { method: 'PUT', body: { sleepLevel: 'good' } });
    assert.deepEqual((await read(call, '1990-06-02')).records, {
      meals: true,
      body: false,
      check: false,
      sleep: false,
    });
    assert.deepEqual((await read(call, '1990-06-03')).records, {
      meals: false,
      body: true,
      check: false,
      sleep: false,
    });
    // A check without a sleep answer is not sleep, and a sleep answer alone is not the check.
    assert.deepEqual((await read(call, '1990-06-04')).records, {
      meals: false,
      body: false,
      check: true,
      sleep: false,
    });
    assert.deepEqual((await read(call, '1990-06-05')).records, {
      meals: false,
      body: false,
      check: false,
      sleep: true,
    });
    assert.equal((await read(call, '1990-06-05')).done, 1);
  });
});

test(
  'the streak counts complete days in a row and ignores a day not finished yet',
  { skip },
  async () => {
    await withApi(pool, async (call) => {
      const all = ['meals', 'body', 'check', 'sleep'];
      // 10, 11, 12 complete; 13 missing; 14 and 15 complete; 16 only partly done.
      for (const day of ['10', '11', '12', '14', '15']) await fillDay(call, `1990-06-${day}`, all);
      await fillDay(call, '1990-06-16', ['meals']);

      assert.equal((await read(call, '1990-06-12')).streak, 3);
      assert.equal((await read(call, '1990-06-13')).streak, 3);
      // The gap on the 13th ends the earlier run.
      assert.equal((await read(call, '1990-06-15')).streak, 2);
      // The 16th is still being filled in, so the streak of the 15th stands.
      const partial = await read(call, '1990-06-16');
      assert.equal(partial.streak, 2);
      assert.equal(partial.done, 1);
      // Two days after the last complete one, the streak is over.
      assert.equal((await read(call, '1990-06-17')).streak, 0);
    });
  },
);

test('a date that does not exist is refused', { skip }, async () => {
  await withApi(pool, async (call) => {
    assert.equal((await call('/api/day-summary/1990-02-30')).status, 400);
  });
});
