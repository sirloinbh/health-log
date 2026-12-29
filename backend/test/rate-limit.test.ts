import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { listenForFetch, withApi } from './helpers.js';

const queries: unknown[] = [];
const pool = {
  query: async (...args: unknown[]) => {
    queries.push(args);
    return { rows: [] };
  },
} as unknown as Pool;

test('requests over the limit get a 429 and never reach the database', async () => {
  await withApi(
    pool,
    async (call) => {
      assert.equal((await call('/api/foods')).status, 200);
      assert.equal((await call('/api/foods')).status, 200);
      const before = queries.length;

      const { status, data } = await call('/api/foods');
      assert.equal(status, 429);
      assert.equal(data['error'], 'Too many requests. Try again in a minute.');
      assert.equal(queries.length, before);
    },
    { requestsPerMinute: 2 },
  );
});

test('writes count toward the limit too', async () => {
  await withApi(
    pool,
    async (call) => {
      await call('/api/meals/2026-01-01/entries/abc', { method: 'DELETE' });
      const body = { name: 'x', servings: 1 };
      assert.equal((await call('/api/meals/2026-01-01', { method: 'POST', body })).status, 429);
    },
    { requestsPerMinute: 1 },
  );
});

// #194: the limit is one budget per client across /api, not one per feature router.
test('requests to different feature routers share one budget', async () => {
  await withApi(
    pool,
    async (call) => {
      assert.notEqual((await call('/api/foods')).status, 429);
      assert.notEqual((await call('/api/body?from=2026-01-01&to=2026-01-07')).status, 429);
      assert.notEqual((await call('/api/goals')).status, 429);
      const before = queries.length;

      for (const path of ['/api/meals/2026-01-01', '/api/report?period=week', '/api/reminders']) {
        assert.equal((await call(path)).status, 429, path);
      }
      assert.equal(queries.length, before);
    },
    { requestsPerMinute: 3 },
  );
});

test('the health check stays available while the API is limited', async () => {
  await withApi(
    pool,
    async (call) => {
      assert.equal((await call('/api/foods')).status, 200);
      assert.equal((await call('/api/foods')).status, 429);
      assert.equal((await call('/api/health')).status, 200);
    },
    { requestsPerMinute: 1 },
  );
});

test('a request forwarded by nginx is limited without a validation error', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const { server, port } = await listenForFetch(createApp(pool, { requestsPerMinute: 1 }));
  t.after(() => server.close());
  const get = () =>
    fetch(`http://127.0.0.1:${port}/api/foods`, { headers: { 'x-forwarded-for': '203.0.113.9' } });

  assert.equal((await get()).status, 200);
  assert.equal((await get()).status, 429);
  assert.equal(logged.mock.callCount(), 0);
});
