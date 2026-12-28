import assert from 'node:assert/strict';
import { test } from 'node:test';

import type express from 'express';
import { Client, Pool } from 'pg';

import { createApp } from '../src/app.js';
import { dbIsolated } from '../src/user-scope.js';
import { listenForFetch, testDatabaseSkip } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);

// The sign-in stand-in: the test names the user in a header.
const asHeader: express.RequestHandler = (req, _res, next) => {
  const id = req.headers['x-test-user'];
  (req as { user?: unknown }).user = { id: typeof id === 'string' ? id : 'nobody' };
  next();
};

async function withUsers(
  pool: Pool,
  access: { ownerUserId: string | undefined; isolated: boolean },
  run: (call: (user: string, path: string, method?: string) => Promise<Response>) => Promise<void>,
) {
  const { server, port } = await listenForFetch(createApp(pool, { auth: asHeader, access }));
  try {
    await run((user, path, method = 'GET') =>
      fetch(`http://127.0.0.1:${String(port)}${path}`, {
        method,
        headers: { 'x-test-user': user },
      }),
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

// Tables that stay shared on purpose: the Level module (a central module, the owner's alone in the API) and the
// migration bookkeeping.
const shared = [
  'schema_migrations',
  'foods',
  'goal_settings',
  'goal_metrics',
  'goal_links',
  'level_plans',
  'level_results',
  'plan_revisions',
  'sub_goals',
];

// #422 and project-standards#1321: with the database role that row-level security applies to, one user cannot read,
// change or back up another user's rows. Needs a test DB where this role may create roles.
test(
  'one user cannot reach another user’s rows, and a non-owner is refused while the role skips row-level security',
  { skip },
  async (t) => {
    const role = `ul_${String(process.pid)}`;
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`DROP OWNED BY ${role}`).catch(() => undefined);
    await admin.query(`DROP ROLE IF EXISTS ${role}`);
    await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD 'pw' NOSUPERUSER NOBYPASSRLS`);
    await admin.query(`GRANT ALL ON ALL TABLES IN SCHEMA public TO ${role}`);
    await admin.query(`GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO ${role}`);
    const roleUrl = new URL(url ?? '');
    roleUrl.username = role;
    roleUrl.password = 'pw';
    const rolePool = new Pool({ connectionString: roleUrl.toString() });
    const ownerPool = new Pool({ connectionString: url });
    t.after(async () => {
      await ownerPool.query(`DELETE FROM body_records WHERE user_id IN ('user-a', 'user-b')`);
      await ownerPool.query(`DELETE FROM symptom_notes WHERE user_id IN ('user-a', 'user-b')`);
      await rolePool.end();
      await ownerPool.end();
      await admin.query(`DROP OWNED BY ${role}`);
      await admin.query(`DROP ROLE ${role}`);
      await admin.end();
    });

    assert.equal(await dbIsolated(rolePool), true);
    assert.equal(await dbIsolated(ownerPool), false);

    // Every table is shared on purpose or has a user_id with a forced policy.
    const { rows: tables } = await ownerPool.query<{
      name: string;
      scoped: boolean;
      forced: boolean;
    }>(
      `SELECT c.relname AS name,
              EXISTS (SELECT 1 FROM information_schema.columns k
                      WHERE k.table_schema = 'public' AND k.table_name = c.relname AND k.column_name = 'user_id') AS scoped,
              c.relforcerowsecurity AS forced
       FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'`,
    );
    for (const table of tables) {
      if (shared.includes(table.name)) assert.equal(table.scoped, false, `${table.name} is shared`);
      else
        assert.deepEqual(
          [table.scoped, table.forced],
          [true, true],
          `${table.name} must be scoped`,
        );
    }

    // Rows of user A, written as user A.
    const client = await rolePool.connect();
    try {
      await client.query(`SELECT set_config('app.user_id', 'user-a', false)`);
      await client.query(
        `INSERT INTO body_records (record_date, weight_kg) VALUES ('2026-01-01', 71.5)`,
      );
      await client.query(
        `INSERT INTO symptom_notes (note_date, note) VALUES ('2026-01-01', 'A-only-note')`,
      );
    } finally {
      await client.query('RESET app.user_id');
      client.release();
    }

    // Isolated database: every user is let in and sees only their own rows.
    await withUsers(rolePool, { ownerUserId: 'owner', isolated: true }, async (call) => {
      const a = await call('user-a', '/api/body/2026-01-01');
      assert.equal(a.status, 200);
      assert.notEqual(((await a.json()) as { record: unknown }).record, null);
      const b = (await (await call('user-b', '/api/body/2026-01-01')).json()) as {
        record: unknown;
      };
      assert.equal(b.record, null);
      // B's backup holds none of A's rows and no user_id; A's holds them.
      const backupOfB = JSON.stringify(await (await call('user-b', '/api/backup')).json());
      assert.doesNotMatch(backupOfB, /A-only-note|71\.5|user_id/);
      const backupOfA = JSON.stringify(await (await call('user-a', '/api/backup')).json());
      assert.match(backupOfA, /A-only-note/);
      assert.doesNotMatch(backupOfA, /user_id/);
      // The Level menu and the whole-file restore are the owner's alone.
      for (const [path, method] of [
        ['/api/level', 'GET'],
        ['/api/LEVEL', 'GET'],
        ['/api/backup/restore', 'POST'],
        ['/api/Backup/Restore', 'POST'],
      ] as const) {
        assert.equal((await call('user-b', path, method)).status, 403, path);
      }
    });

    // The role skips row-level security (today's deploy): only the owner is let in.
    await withUsers(ownerPool, { ownerUserId: 'owner', isolated: false }, async (call) => {
      assert.equal((await call('user-a', '/api/body/2026-01-01')).status, 403);
      assert.equal((await call('owner', '/api/body/2026-01-01')).status, 200);
      assert.equal((await call('owner', '/api/health')).status, 200);
    });
  },
);
