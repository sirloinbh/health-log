import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';

import { Pool } from 'pg';

import { testDatabaseSkip, withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);

// #538: adding a visit, medicine, lab result or symptom note again after a lost answer. Made-up values, on a day far
// from any real record and from the days other test files use.
const day = '1974-04-01';
const routes = [
  {
    name: 'visit',
    path: '/api/visits',
    table: 'clinic_visits',
    dateColumn: 'visit_date',
    body: { date: day, clinic: 'made-up clinic', reason: 'made-up cough' },
    other: { date: day, clinic: 'made-up clinic two' },
  },
  {
    name: 'medicine',
    path: '/api/medications',
    table: 'medications',
    dateColumn: 'start_on',
    body: { name: 'made-up pill', startOn: day, endOn: day },
    other: { name: 'made-up syrup', startOn: day, endOn: day },
  },
  {
    name: 'lab result',
    path: '/api/labs',
    table: 'lab_results',
    dateColumn: 'test_date',
    body: { date: day, name: 'made-up test', value: 1.5 },
    other: { date: day, name: 'made-up test', value: 2.5 },
  },
  {
    name: 'symptom note',
    path: `/api/symptoms/${day}`,
    table: 'symptom_notes',
    dateColumn: 'note_date',
    body: { note: 'made-up ache' },
    other: { note: 'made-up cough' },
  },
];

let pool: Pool;

const clean = async () => {
  for (const { table, dateColumn } of routes)
    await pool.query(`DELETE FROM ${table} WHERE ${dateColumn} = $1`, [day]);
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

for (const { name, path, table, dateColumn, body, other } of routes) {
  test(
    `a ${name} sent twice with one key is stored once and answered the same`,
    { skip },
    async (t) => {
      t.after(clean);
      const stored = async () => {
        const { rows } = await pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM ${table} WHERE ${dateColumn} = $1`,
          [day],
        );
        return rows[0]!.n;
      };
      await withApi(pool, async (call) => {
        const post = (sent: object, key?: string) =>
          call(path, {
            method: 'POST',
            body: sent,
            ...(key ? { headers: { 'idempotency-key': key } } : {}),
          });
        const key = randomUUID();
        const first = await post(body, key);
        const again = await post(body, key);
        assert.equal(first.status, 201);
        assert.equal(again.status, 201);
        assert.deepEqual(again.data, first.data);
        assert.equal(await stored(), 1);

        // Both presses may be on their way at once.
        const both = randomUUID();
        const answers = await Promise.all([post(other, both), post(other, both)]);
        assert.deepEqual(answers[0]!.data, answers[1]!.data);
        assert.equal(await stored(), 2);

        // The key of one record does not let another one pass as saved.
        assert.equal((await post(other, key)).status, 409);
        assert.equal(await stored(), 2);

        // Without a key, or with a new one, the same record can be added again.
        assert.equal((await post(body)).status, 201);
        assert.equal((await post(body, randomUUID())).status, 201);
        assert.equal(await stored(), 4);
      });
    },
  );
}

test('a refused add stores no key, so it can be sent again', { skip }, async () => {
  await withApi(pool, async (call) => {
    const key = randomUUID();
    for (const path of ['/api/medications', '/api/labs']) {
      const linked = { visitId: 2_000_000_000 };
      const body =
        path === '/api/labs'
          ? { date: day, name: 'made-up test', value: 1, ...linked }
          : { name: 'made-up pill', startOn: day, ...linked };
      const { status, data } = await call(path, {
        method: 'POST',
        body,
        headers: { 'idempotency-key': key },
      });
      assert.equal(status, 400);
      assert.equal(data['error'], 'The linked clinic visit could not be found');
    }
    const { rows } = await pool.query('SELECT 1 FROM meal_request_keys WHERE key = $1', [key]);
    assert.equal(rows.length, 0);
  });
});
