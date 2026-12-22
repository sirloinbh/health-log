import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import type express from 'express';
import { Pool } from 'pg';

import { operations } from '../src/openapi.js';
import { testDatabaseSkip, withApi } from './helpers.js';
import { expectResponse } from './standard/response.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);

const users = ['settings-test-a', 'settings-test-b'];
let pool: Pool;

before(async () => {
  if (skip) return;
  pool = new Pool({ connectionString: url });
  await pool.query('DELETE FROM user_settings WHERE user_id = ANY($1)', [users]);
});

after(async () => {
  if (skip) return;
  await pool.query('DELETE FROM user_settings WHERE user_id = ANY($1)', [users]);
  await pool.end();
});

// #499. Needs a test DB with database/migrations applied; skipped without it.
test(
  'per-user settings: defaults first, each user keeps their own, a bad value is refused',
  { skip },
  async () => {
    // The sign-in stand-in: the test names the signed-in user.
    let current = users[0] ?? '';
    const auth: express.RequestHandler = (req, _res, next) => {
      (req as { user?: unknown }).user = { id: current };
      next();
    };
    await withApi(
      pool,
      async (call) => {
        const first = await call('/api/settings');
        expectResponse(operations, 'GET /api/settings', first);
        assert.deepEqual(first.data, {
          settings: { timeZone: 'Asia/Seoul', weightUnit: 'kg', currency: 'KRW' },
          saved: false,
        });

        const body = { timeZone: 'America/New_York', weightUnit: 'lb', currency: 'USD' };
        const saved = await call('/api/settings', { method: 'PUT', body });
        expectResponse(operations, 'PUT /api/settings', saved);
        assert.deepEqual(saved.data, { settings: body, saved: true });

        assert.deepEqual((await call('/api/settings')).data, { settings: body, saved: true });

        current = users[1] ?? '';
        assert.equal((await call('/api/settings')).data['saved'], false, 'user B saved nothing');
        const bad = await call('/api/settings', {
          method: 'PUT',
          body: { ...body, timeZone: 'Mars/Base' },
        });
        expectResponse(operations, 'PUT /api/settings', bad);
        assert.equal(bad.status, 400);
      },
      { auth },
    );
  },
);
