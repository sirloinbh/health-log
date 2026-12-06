import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { Pool } from 'pg';

import { testDatabaseSkip, withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);

type Result = { title: string; href: string; kind: string; snippet: string };

// Far from any real record; made-up values only.
const marker = 'zz-test-search390';

let pool: Pool;

const clean = async () => {
  await pool.query('DELETE FROM lab_results WHERE name ILIKE $1', [`${marker}%`]);
  await pool.query('DELETE FROM clinic_visits WHERE clinic ILIKE $1', [`${marker}%`]);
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

test(
  'a word from a saved lab result and clinic visit finds it, without its value; % matches literally',
  { skip },
  async () => {
    await pool.query(
      "INSERT INTO lab_results (test_date, name, value, unit, note) VALUES ('1990-03-05', $1, 123.4, 'mg/dL', 'fasting')",
      [`${marker} cholesterol`],
    );
    await pool.query("INSERT INTO clinic_visits (visit_date, clinic) VALUES ('1990-03-06', $1)", [
      `${marker} breakfast`,
    ]);
    await withApi(pool, async (call) => {
      const found = (await call(`/api/search?q=${marker.toUpperCase()}`)).data[
        'results'
      ] as Result[];
      assert.deepEqual(found.map((r) => r.href).sort(), ['/labs', '/visits']);
      const lab = found.find((r) => r.href === '/labs')!;
      assert.equal(lab.title, `${marker} cholesterol`);
      assert.equal(lab.snippet, 'Lab result · 1990-03-05');
      assert.ok(!JSON.stringify(found).includes('123.4'), 'the measured value is not returned');
      const both = (await call(`/api/search?q=${marker}%20fasting`)).data['results'] as Result[];
      assert.deepEqual(
        both.map((r) => r.href),
        ['/labs'],
      );
      // A literal % after the marker matches nothing; as a wildcard it would match the rows above.
      assert.deepEqual((await call(`/api/search?q=${marker}%25`)).data['results'], []);
    });
  },
);
