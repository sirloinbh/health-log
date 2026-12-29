import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';

import { Pool } from 'pg';

import { testDatabaseSkip, withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);

// Far from any real record.
const first = '1990-03-01';
const last = '1990-03-31';

let pool: Pool;

const clean = () =>
  pool.query('DELETE FROM intake_entries WHERE record_date BETWEEN $1 AND $2', [first, last]);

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

type Day = {
  date: string;
  kinds: Record<string, { count: number; amount: number }>;
  caffeineMg: number;
};

test('counts go up and down, add up in mg, and stop at 0', { skip }, async () => {
  await withApi(pool, async (call) => {
    const empty = await call('/api/intake/1990-03-05');
    assert.equal(empty.status, 200);
    assert.equal((empty.data as unknown as Day).caffeineMg, 0);
    assert.equal('water' in (empty.data as unknown as Day).kinds, false);

    for (const kind of ['coffee', 'coffee', 'tea']) {
      const { status } = await call('/api/intake/1990-03-05', { method: 'POST', body: { kind } });
      assert.equal(status, 201);
    }
    const day = (await call('/api/intake/1990-03-05')).data as unknown as Day;
    assert.deepEqual(day.kinds['coffee'], { count: 2, amount: 190 });
    assert.equal(day.caffeineMg, 230);

    const minus = await call('/api/intake/1990-03-05/coffee', { method: 'DELETE' });
    assert.equal((minus.data as unknown as Day).kinds['coffee']?.count, 1);

    for (let i = 0; i < 3; i += 1)
      await call('/api/intake/1990-03-05/energy', { method: 'DELETE' });
    const after = (await call('/api/intake/1990-03-05')).data as unknown as Day;
    assert.equal(after.kinds['energy']?.count, 0);
  });
});

test('a drink on a past day has no time, other days are separate', { skip }, async () => {
  await withApi(pool, async (call) => {
    await call('/api/intake/1990-03-06', { method: 'POST', body: { kind: 'tea' } });
    const { rows } = await pool.query(
      "SELECT consumed_at FROM intake_entries WHERE record_date = '1990-03-06'",
    );
    assert.equal(rows[0].consumed_at, null);
    const other = (await call('/api/intake/1990-03-07')).data as unknown as Day;
    assert.equal(other.kinds['tea']?.count, 0);
  });
});

test('a drink counted on today keeps its time', { skip }, async () => {
  await withApi(
    pool,
    async (call) => {
      await call('/api/intake/1990-03-08', { method: 'POST', body: { kind: 'coffee' } });
      const { rows } = await pool.query(
        "SELECT consumed_at FROM intake_entries WHERE record_date = '1990-03-08'",
      );
      assert.ok(rows[0].consumed_at instanceof Date);
    },
    { today: () => '1990-03-08' },
  );
});

test('the count per kind is limited and bad input is a 400', { skip }, async () => {
  await withApi(pool, async (call) => {
    const bad = await call('/api/intake/1990-03-09', { method: 'POST', body: { kind: 'beer' } });
    assert.equal(bad.status, 400);
    assert.equal((await call('/api/intake/1990-03-09/beer', { method: 'DELETE' })).status, 400);
    assert.equal((await call('/api/intake/not-a-date')).status, 400);
    // Water is a daily level now, not a drink to count (#371).
    assert.equal(
      (await call('/api/intake/1990-03-09', { method: 'POST', body: { kind: 'water' } })).status,
      400,
    );
    assert.equal((await call('/api/intake/1990-03-09/water', { method: 'DELETE' })).status, 400);
    for (let i = 0; i < 52; i += 1) {
      await call('/api/intake/1990-03-09', { method: 'POST', body: { kind: 'coffee' } });
    }
    const day = (await call('/api/intake/1990-03-09')).data as unknown as Day;
    assert.equal(day.kinds['coffee']?.count, 50);
  });
});

test(
  'an add with the same key is stored once and answers the day as it is now',
  { skip },
  async () => {
    await withApi(pool, async (call) => {
      const path = '/api/intake/1990-03-10';
      const add = (kind: string, key: string) =>
        call(path, { method: 'POST', body: { kind }, headers: { 'Idempotency-Key': key } });
      const coffee = async () => ((await call(path)).data as unknown as Day).kinds['coffee']?.count;
      const key = randomUUID();
      // The same tap twice at one moment, then once more.
      const both = await Promise.all([add('coffee', key), add('coffee', key)]);
      assert.deepEqual(
        both.map(({ status }) => status),
        [201, 201],
      );
      assert.equal(await coffee(), 1);
      assert.equal((await add('coffee', randomUUID())).status, 201);
      const late = await add('coffee', key);
      assert.equal(late.status, 201);
      assert.equal((late.data as unknown as Day).kinds['coffee']?.count, 2);
      assert.equal(await coffee(), 2);

      assert.equal((await add('tea', key)).status, 409);
      assert.equal((await add('coffee', 'not-a-uuid')).status, 400);
    });
  },
);
