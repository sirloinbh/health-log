import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { at, withApi } from './helpers.js';

test('a repeated search parameter is rejected instead of failing on the server', async () => {
  const pool = { query: async () => ({ rows: [] }) } as unknown as Pool;
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/foods?q=a&q=b');
    assert.equal(status, 400);
    assert.equal(data['error'], 'The search term is not valid');
  });
});

test('a list position that is not a plain whole number is rejected', async () => {
  const pool = { query: async () => ({ rows: [] }) } as unknown as Pool;
  await withApi(pool, async (call) => {
    for (const offset of ['-1', '1.5', 'abc', '', '1e3', '12345678']) {
      const { status, data } = await call(`/api/foods?offset=${offset}`);
      assert.equal(status, 400, offset);
      assert.equal(data['error'], 'The list offset is not valid');
    }
    assert.equal((await call('/api/foods?offset=1&offset=2')).status, 400);
  });
});

test('a list asks for one food past the page to know whether another page exists', async () => {
  const calls: unknown[][] = [];
  const row = (id: number) => ({ id: String(id), name: `음식${id}`, serving_size: '1' });
  const pool = {
    query: async (...args: unknown[]) => {
      calls.push(args);
      const [, params] = args as [string, unknown[]];
      const count = params[3] === 0 ? 101 : 3;
      return { rows: Array.from({ length: count }, (_, index) => row(index + 1)) };
    },
  } as unknown as Pool;
  await withApi(pool, async (call) => {
    const first = await call('/api/foods');
    assert.equal((first.data['foods'] as unknown[]).length, 100);
    assert.equal(first.data['nextOffset'], 100);
    assert.deepEqual((at(calls, 0)[1] as unknown[]).slice(2), [101, 0]);

    const last = await call('/api/foods?offset=100');
    assert.equal((last.data['foods'] as unknown[]).length, 3);
    assert.equal(last.data['nextOffset'], null);
    assert.deepEqual((at(calls, 1)[1] as unknown[]).slice(2), [101, 100]);
  });
});

// #531: foods are shared by every account, so nothing an account sends may change them.
test('no route changes a stored food', async () => {
  const queries: unknown[] = [];
  const pool = {
    query: async (...args: unknown[]) => {
      queries.push(args);
      return { rows: [] };
    },
  } as unknown as Pool;
  const body = { name: 'Made-up food', servingSize: 1, servingUnit: 'g' };
  await withApi(pool, async (call) => {
    assert.equal((await call('/api/foods', { method: 'POST', body })).status, 404);
    assert.equal((await call('/api/foods/1', { method: 'PUT', body })).status, 404);
    assert.equal((await call('/api/foods/recent')).status, 404);
  });
  assert.equal(queries.length, 0);
});
