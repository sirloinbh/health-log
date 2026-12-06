import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { Pool } from 'pg';

import { at, testDatabaseSkip, withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);

// Far from any real record, and apart from the other 1985 tests (June). Made-up values only.
const first = '1985-07-01';
const last = '1985-08-31';
// Searches match these, so the names carry a tag no real clinic or procedure has.
const tag = '#39가상';

let pool: Pool;

const clean = () =>
  pool.query('DELETE FROM clinic_visits WHERE visit_date BETWEEN $1 AND $2', [first, last]);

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

type Visit = {
  id: number;
  date: string;
  clinic: string;
  reason: string | null;
  treatment: string | null;
  nextVisitOn: string | null;
};

type Call = Parameters<Parameters<typeof withApi>[1]>[0];

const create = async (call: Call, body: object) => {
  const { status, data } = await call('/api/visits', { method: 'POST', body });
  assert.equal(status, 201, JSON.stringify(data));
  return data as unknown as Visit;
};

test('a visit is saved and read back by its day', { skip }, async (t) => {
  t.after(clean);
  await withApi(pool, async (call) => {
    const saved = await create(call, {
      date: '1985-07-02',
      clinic: `  ${tag}피부과  `,
      reason: '가상 기침',
      treatment: '',
      nextVisitOn: '1985-07-30',
    });
    assert.deepEqual(saved, {
      id: saved.id,
      date: '1985-07-02',
      clinic: `${tag}피부과`,
      reason: '가상 기침',
      treatment: null,
      nextVisitOn: '1985-07-30',
    });
    const day = await call('/api/visits?date=1985-07-02');
    assert.equal(day.status, 200);
    assert.deepEqual(day.data, { visits: [saved], more: false });
    const other = await call('/api/visits?date=1985-07-03');
    assert.deepEqual(other.data, { visits: [], more: false });
  });
});

test('visits can be found by clinic, reason or treatment', { skip }, async (t) => {
  t.after(clean);
  await withApi(pool, async (call) => {
    const derm = await create(call, {
      date: '1985-07-05',
      clinic: `${tag}맑은피부과`,
      treatment: `${tag}물광주사`,
    });
    const dentist = await create(call, {
      date: '1985-07-06',
      clinic: `${tag}튼튼치과`,
      reason: `${tag}충치`,
    });
    const found = async (q: string) =>
      ((await call(`/api/visits?q=${encodeURIComponent(q)}`)).data['visits'] as Visit[]).map(
        (visit) => visit.id,
      );
    assert.deepEqual(await found(`${tag}맑은`), [derm.id]);
    assert.deepEqual(await found(`${tag}물광`), [derm.id]);
    assert.deepEqual(await found(`${tag}튼튼`), [dentist.id]);
    assert.deepEqual(await found(`${tag}충치`), [dentist.id]);
    // Newest first, and a search word with % or _ is matched as written.
    assert.deepEqual(await found(tag), [dentist.id, derm.id]);
    assert.deepEqual(await found(`${tag}%`), []);
  });
});

test(
  'visits come twenty at a time, newest first, and say when more are left',
  { skip },
  async (t) => {
    t.after(clean);
    // 21 visits over 21 days, each with a clinic only this test uses.
    const days = Array.from(
      { length: 21 },
      (_, index) => `1985-08-${String(index + 5).padStart(2, '0')}`,
    );
    await withApi(pool, async (call) => {
      for (const date of days) await create(call, { date, clinic: `${tag}쪽${date}` });
      const first = await call(`/api/visits?q=${encodeURIComponent(`${tag}쪽`)}`);
      const firstPage = first.data as unknown as { visits: Visit[]; more: boolean };
      assert.equal(firstPage.visits.length, 20);
      assert.equal(firstPage.more, true);
      assert.equal(at(firstPage.visits, 0).date, '1985-08-25');
      const second = await call(`/api/visits?q=${encodeURIComponent(`${tag}쪽`)}&offset=20`);
      const secondPage = second.data as unknown as { visits: Visit[]; more: boolean };
      assert.deepEqual(
        secondPage.visits.map((visit) => visit.date),
        ['1985-08-05'],
      );
      assert.equal(secondPage.more, false);
    });
  },
);

test(
  'an underscore in the search words is matched as written, not as any character',
  { skip },
  async (t) => {
    t.after(clean);
    await withApi(pool, async (call) => {
      const underscore = await create(call, { date: '1985-07-20', clinic: `${tag}A_B의원` });
      await create(call, { date: '1985-07-21', clinic: `${tag}AXB의원` });
      const found = (await call(`/api/visits?q=${encodeURIComponent(`${tag}A_B`)}`)).data[
        'visits'
      ] as Visit[];
      assert.deepEqual(
        found.map((visit) => visit.id),
        [underscore.id],
      );
    });
  },
);

test('saving again replaces the visit', { skip }, async (t) => {
  t.after(clean);
  await withApi(pool, async (call) => {
    const saved = await create(call, {
      date: '1985-07-10',
      clinic: `${tag}의원`,
      reason: '가상 이유',
      treatment: '가상 처치',
    });
    const { status, data } = await call(`/api/visits/${saved.id}`, {
      method: 'PUT',
      body: { date: '1985-07-11', clinic: `${tag}의원`, treatment: `${tag}다` },
    });
    assert.equal(status, 200, JSON.stringify(data));
    const updated = data as unknown as Visit;
    assert.equal(updated.date, '1985-07-11');
    assert.equal(updated.reason, null);
    assert.equal(updated.treatment, `${tag}다`);
    const missing = await call('/api/visits/999999999', {
      method: 'PUT',
      body: { date: '1985-07-11', clinic: `${tag}의원` },
    });
    assert.equal(missing.status, 404);
  });
});

test('a visit is deleted, and deleting it again is a 404', { skip }, async (t) => {
  t.after(clean);
  await withApi(pool, async (call) => {
    const saved = await create(call, { date: '1985-07-15', clinic: `${tag}의원` });
    assert.equal((await call(`/api/visits/${saved.id}`, { method: 'DELETE' })).status, 204);
    assert.equal((await call(`/api/visits/${saved.id}`, { method: 'DELETE' })).status, 404);
  });
});

test('the old tables and columns are gone', { skip }, async () => {
  const { rows } = await pool.query<{ name: string }>(
    `SELECT column_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'clinic_visits'`,
  );
  const names = rows.map((row) => row.name);
  for (const gone of ['department', 'cost', 'note']) assert.ok(!names.includes(gone), gone);
  for (const kept of ['reason', 'treatment', 'next_visit_on'])
    assert.ok(names.includes(kept), kept);
  const table = await pool.query(`SELECT to_regclass('public.clinic_procedures') AS found`);
  assert.equal(table.rows[0].found, null);
});

test('the database refuses what the API would never write', { skip }, async (t) => {
  t.after(clean);
  for (const [sql, values] of [
    ['INSERT INTO clinic_visits (visit_date, clinic) VALUES ($1, $2)', ['1985-08-10', '']],
    [
      'INSERT INTO clinic_visits (visit_date, clinic, next_visit_on) VALUES ($1, $2, $3)',
      ['1985-08-10', `${tag}의원`, '1985-08-09'],
    ],
    [
      'INSERT INTO clinic_visits (visit_date, clinic, reason) VALUES ($1, $2, $3)',
      ['1985-08-10', `${tag}의원`, '가'.repeat(301)],
    ],
    [
      'INSERT INTO clinic_visits (visit_date, clinic, treatment) VALUES ($1, $2, $3)',
      ['1985-08-10', `${tag}의원`, ''],
    ],
  ] as const) {
    await assert.rejects(pool.query(sql, [...values]), /violates check constraint/);
  }
});
