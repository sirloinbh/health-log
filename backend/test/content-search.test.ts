import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { wordPatterns } from '../src/content-search.js';
import { withApi } from './helpers.js';

// #390: the search endpoint refuses a bad query before any database use, escapes the words, and maps the rows.
function untouchedPool() {
  const fail = () => {
    throw new Error('The database must not be used for invalid input');
  };
  return { query: fail, connect: fail } as unknown as Pool;
}

const message = 'Search term must be 1 to 100 characters';
const refused: { name: string; query: string; error: string }[] = [
  { name: 'a missing term', query: '', error: message },
  { name: 'a blank term', query: 'q=%20%20', error: message },
  { name: 'a term over 100 characters', query: `q=${'a'.repeat(101)}`, error: message },
  { name: 'two terms', query: 'q=a&q=b', error: message },
  {
    name: 'an unknown filter',
    query: 'q=a&limit=5',
    error: 'The search request contains an unknown filter',
  },
];

for (const { name, query, error } of refused) {
  test(`the search refuses ${name}`, async () => {
    await withApi(untouchedPool(), async (call) => {
      const { status, data } = await call(`/api/search?${query}`);
      assert.equal(status, 400);
      assert.equal(data['error'], error);
    });
  });
}

test('every word becomes one pattern, and % _ and backslash match literally', () => {
  assert.deepEqual(wordPatterns('  oat  100%_a\\b '), ['%oat%', '%100\\%\\_a\\\\b%']);
});

test('the search asks for the word patterns and answers { results } of content records', async () => {
  const asked: { text: string; params: unknown[] }[] = [];
  const pool = {
    query: (text: string, params: unknown[]) => {
      asked.push({ text, params });
      return Promise.resolve({
        rows: [
          { title: 'Oat clinic', path: '/visits', snippet: 'Clinic · 2026-11-02' },
          { title: 'x'.repeat(100), path: '/daily/2026-11-10', snippet: 'Day note · 2026-11-10' },
        ],
      });
    },
  } as unknown as Pool;
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/search?q=%20Oat%20milk%20');
    assert.equal(status, 200);
    assert.deepEqual(asked[0]?.params, [['%Oat%', '%milk%']]);
    assert.match(asked[0]?.text ?? '', /LIMIT 20/);
    assert.doesNotMatch(asked[0]?.text ?? '', /value|weight_kg|systolic/);
    assert.deepEqual(data['results'], [
      { title: 'Oat clinic', href: '/visits', kind: 'content', snippet: 'Clinic · 2026-11-02' },
      {
        title: `${'x'.repeat(79)}…`,
        href: '/daily/2026-11-10',
        kind: 'content',
        snippet: 'Day note · 2026-11-10',
      },
    ]);
  });
});
