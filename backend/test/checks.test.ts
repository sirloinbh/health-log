import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { withApi } from './helpers.js';

const path = '/api/checks/2026-03-15';

const recording = () => {
  const queries: unknown[] = [];
  const pool = {
    query: async (...args: unknown[]) => {
      queries.push(args);
      return { rows: [], rowCount: 0 };
    },
    connect: async () => {
      throw new Error('a rejected request must not open a transaction');
    },
  } as unknown as Pool;
  return { pool, queries };
};

// Rejected input must never reach the database.
const rejects = async (body: unknown, message: string) => {
  const { pool, queries } = recording();
  await withApi(pool, async (call) => {
    const { status, data } = await call(path, { method: 'PUT', body });
    assert.equal(status, 400, JSON.stringify(body));
    assert.match(String(data['error']), new RegExp(message));
  });
  assert.equal(queries.length, 0);
};

test('a sleep level is good, normal or short; nothing else stands for one', async () => {
  for (const value of ['yes', true, 1, 'GOOD']) {
    await rejects({ sleepLevel: value }, 'Sleep must be good, normal or short');
  }
});

test('a check is yes, no or left out; nothing else stands for one', async () => {
  for (const value of ['true', 1, 0, 'yes']) {
    await rejects({ smoked: value }, 'Smoked must be either yes or no');
    await rejects({ drank: value }, 'Drank alcohol must be either yes or no');
    await rejects({ muchSugar: value }, 'Lots of sugar must be either yes or no');
  }
});

test('the water is enough, normal, little or left out; nothing else stands for one', async () => {
  for (const value of [true, false, 1, 'good', 'Enough', '']) {
    await rejects({ waterLevel: value }, 'Water must be enough, normal or little');
  }
});

test('the diet is kept, normal, overate or left out; nothing else stands for one', async () => {
  for (const value of [true, false, 1, 'good', 'Kept', '']) {
    await rejects({ dietLevel: value }, 'Diet must be kept, normal or overate');
  }
});

test('a score is a whole number from 1 to 5 or left out', async () => {
  for (const key of ['mood', 'energy', 'stress']) {
    for (const value of [0, 6, -1, 2.5, '3', true, []]) {
      await rejects({ [key]: value }, 'must be a whole number from 1 to 5');
    }
  }
});

test('the memo is text of at most 200 characters', async () => {
  await rejects({ memo: 'a'.repeat(201) }, '200 characters or fewer');
  await rejects({ memo: 3 }, 'The note is not valid');
  await rejects({ memo: 'a\u0000b' }, 'character that is not allowed');
});

test('a check needs something in it', async () => {
  await rejects({}, 'at least one check, score or note');
  await rejects(
    { dietLevel: null, sleepLevel: null, mood: null, memo: '   ' },
    'at least one check',
  );
  await rejects([], 'request body');
});

test('a date that does not exist is rejected everywhere', async () => {
  const { pool, queries } = recording();
  await withApi(pool, async (call) => {
    for (const [method, target] of [
      ['GET', '/api/checks/2026-02-30'],
      ['PUT', '/api/checks/2026-13-01'],
      ['DELETE', '/api/checks/today'],
    ] as const) {
      const body = method === 'PUT' ? { dietLevel: 'kept' } : undefined;
      const { status, data } = await call(target, { method, body });
      assert.equal(status, 400, target);
      assert.equal(data['error'], 'The date is not valid');
    }
  });
  assert.equal(queries.length, 0);
});

test('deleting a day with no check answers 404', async () => {
  await withApi(recording().pool, async (call) => {
    const { status, data } = await call(path, { method: 'DELETE' });
    assert.equal(status, 404);
    assert.equal(data['error'], 'Daily check not found');
  });
});
