import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { symptomInput } from '../src/symptoms.js';
import { withApi } from './helpers.js';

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

test('a note is trimmed, and 500 emoji are allowed but 501 are not', () => {
  assert.equal(symptomInput.parse({ note: '  mild headache ' }).note, 'mild headache');
  assert.equal(symptomInput.parse({ note: '🤕'.repeat(500) }).note.length, 1000);
  assert.throws(() => symptomInput.parse({ note: '🤕'.repeat(501) }), /500 characters or fewer/);
  assert.throws(() => symptomInput.parse({ note: '   ' }), /Enter the symptom/);
  assert.throws(() => symptomInput.parse({}), /Enter the symptom/);
});

test('a bad date, id or body is refused before the database and never echoes the note', async () => {
  const { pool, queries } = recording();
  await withApi(pool, async (call) => {
    const secret = 'sharp pain in the left knee';
    for (const [method, path, body, message] of [
      ['POST', '/api/symptoms/2026-02-30', { note: secret }, /date/i],
      ['POST', '/api/symptoms/2026-03-15', { note: '' }, /Enter the symptom/],
      ['POST', '/api/symptoms/2026-03-15', { note: 'a\u0000b' }, /NUL/],
      ['POST', '/api/symptoms/2026-03-15', { note: 'x'.repeat(501) }, /500 characters/],
      ['PUT', '/api/symptoms/2026-03-15/abc', { note: secret }, /Invalid symptom note ID/],
      ['DELETE', '/api/symptoms/2026-03-15/abc', undefined, /Invalid symptom note ID/],
    ] as const) {
      const { status, data } = await call(path, { method, body });
      assert.equal(status, 400, `${method} ${path}`);
      assert.match(String(data['error']), message);
      assert.ok(!String(data['error']).includes(secret), 'the message does not repeat the note');
    }
  });
  assert.equal(queries.length, 0);
});
