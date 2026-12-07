import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { Pool } from 'pg';

import { at, testDatabaseSkip, withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);

// Far from any real record.
const first = '1990-04-01';
const last = '1990-04-30';

let pool: Pool;

const clean = () =>
  pool.query('DELETE FROM symptom_notes WHERE note_date BETWEEN $1 AND $2', [first, last]);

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

type Day = { date: string; notes: { id: number; note: string }[] };

test('notes are added, edited and deleted per day, oldest first', { skip }, async () => {
  await withApi(pool, async (call) => {
    const empty = (await call('/api/symptoms/1990-04-05')).data as unknown as Day;
    assert.deepEqual(empty.notes, []);

    const one = await call('/api/symptoms/1990-04-05', {
      method: 'POST',
      body: { note: ' made-up headache ' },
    });
    assert.equal(one.status, 201);
    await call('/api/symptoms/1990-04-05', { method: 'POST', body: { note: 'made-up cough' } });
    await call('/api/symptoms/1990-04-06', { method: 'POST', body: { note: 'other day' } });

    const day = (await call('/api/symptoms/1990-04-05')).data as unknown as Day;
    assert.deepEqual(
      day.notes.map(({ note }) => note),
      ['made-up headache', 'made-up cough'],
    );

    const id = at(day.notes, 0).id;
    const edited = await call(`/api/symptoms/1990-04-05/${id}`, {
      method: 'PUT',
      body: { note: 'headache, better now' },
    });
    assert.equal(edited.status, 200);
    assert.equal((edited.data as unknown as Day).notes[0]?.note, 'headache, better now');

    // A note belongs to its day: another day's address does not reach it.
    const wrongDay = await call(`/api/symptoms/1990-04-06/${id}`, { method: 'DELETE' });
    assert.equal(wrongDay.status, 404);

    const removed = await call(`/api/symptoms/1990-04-05/${id}`, { method: 'DELETE' });
    assert.equal(removed.status, 200);
    assert.deepEqual(
      (removed.data as unknown as Day).notes.map(({ note }) => note),
      ['made-up cough'],
    );
    assert.equal((await call(`/api/symptoms/1990-04-05/${id}`, { method: 'DELETE' })).status, 404);
    assert.equal(
      (await call(`/api/symptoms/1990-04-05/${id}`, { method: 'PUT', body: { note: 'x' } })).status,
      404,
    );
  });
});

test('a day holds at most 50 notes', { skip }, async () => {
  await pool.query(
    "INSERT INTO symptom_notes (note_date, note) SELECT '1990-04-10', 'n' || g FROM generate_series(1, 50) g",
  );
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/symptoms/1990-04-10', {
      method: 'POST',
      body: { note: 'one too many' },
    });
    assert.equal(status, 409);
    assert.match(String(data['error']), /at most 50/);
  });
});
