import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import {
  accessFromEnv,
  currentUserId,
  scopedPool,
  toolsAsCaller,
  userScope,
} from '../src/user-scope.js';

type Call = { text: string; values?: unknown[] };

// A pool that records what runs on it and which connections are still checked out.
function fakePool(options: { failReset?: boolean } = {}) {
  const calls: Call[] = [];
  const state = { open: 0, destroyed: 0 };
  const pool = {
    async connect() {
      state.open++;
      return {
        async query(text: string, values?: unknown[]) {
          calls.push(values ? { text, values } : { text });
          if (options.failReset && text.startsWith('RESET')) throw new Error('connection lost');
          return { rows: [] };
        },
        release(destroy?: boolean) {
          state.open--;
          if (destroy) state.destroyed++;
        },
      };
    },
    async query(text: string) {
      calls.push({ text });
      return { rows: [] };
    },
    marker: 'kept',
  };
  return { pool: pool as unknown as Pool, calls, state };
}

const runAs = (
  req: object,
  run: () => Promise<unknown>,
  access?: { ownerUserId: string | undefined; isolated: boolean },
) =>
  new Promise<{ status: number | undefined; result: unknown }>((resolve, reject) => {
    let status: number | undefined;
    const res = {
      status(code: number) {
        status = code;
        return res;
      },
      json() {
        resolve({ status, result: undefined });
      },
    };
    userScope(access)(req as never, res as never, () => {
      run().then((result) => resolve({ status, result }), reject);
    });
  });

test('a request runs its queries as the signed-in user and the user is reset on release', async () => {
  const { pool, calls, state } = fakePool();
  const scoped = scopedPool(pool);
  await runAs({ path: '/x', user: { id: 'user-a' } }, async () => {
    assert.equal(currentUserId(), 'user-a');
    await scoped.query('SELECT 1');
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(
    calls.map((c) => c.text),
    ['SELECT set_config($1, $2, false)', 'SELECT 1', 'RESET app.user_id'],
  );
  assert.deepEqual(calls[0]?.values, ['app.user_id', 'user-a']);
  assert.equal(state.open, 0);
  assert.equal(state.destroyed, 0);
});

test('a connection that cannot be reset is destroyed, not pooled', async () => {
  const { pool, state } = fakePool({ failReset: true });
  await runAs({ path: '/x', user: { id: 'user-a' } }, async () => {
    const client = await scopedPool(pool).connect();
    client.release();
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.destroyed, 1);
  assert.equal(state.open, 0);
});

test('outside a request the plain pool is used and nothing is set', async () => {
  const { pool, calls } = fakePool();
  await scopedPool(pool).query('SELECT 1');
  assert.deepEqual(
    calls.map((c) => c.text),
    ['SELECT 1'],
  );
  assert.equal((scopedPool(pool) as unknown as { marker: string }).marker, 'kept');
});

test('a request with no user is refused; the health check is not', async () => {
  const refused = await runAs({ path: '/notes' }, async () => 'ran');
  assert.equal(refused.status, 401);
  const health = await runAs({ path: '/health' }, async () => currentUserId());
  assert.equal(health.result, undefined);
});

test('while the role skips row-level security only the owner is let in; the Level menu is the owner’s alone', async () => {
  const open = { ownerUserId: 'owner', isolated: false };
  const closed = { ownerUserId: 'owner', isolated: true };
  const ask = (user: string, path: string, access: typeof open) =>
    runAs({ path, user: { id: user } }, async () => 'ran', access).then((r) => r.status);
  assert.equal(await ask('other', '/educations', open), 403);
  assert.equal(await ask('owner', '/educations', open), undefined);
  assert.equal(await ask('other', '/educations', closed), undefined);
  for (const path of ['/level', '/backup/restore']) {
    assert.equal(await ask('other', path, closed), 403, path);
    assert.equal(await ask('owner', path, closed), undefined, path);
  }
});

test('without OWNER_USER_ID the API refuses to start on a role that skips row-level security', async () => {
  const pool = (isolated: boolean) => ({ query: async () => ({ rows: [{ isolated }] }) });
  await assert.rejects(accessFromEnv(pool(false) as never, {}), /OWNER_USER_ID is required/);
  assert.deepEqual(await accessFromEnv(pool(false) as never, { OWNER_USER_ID: 'owner' }), {
    ownerUserId: 'owner',
    isolated: false,
  });
  assert.deepEqual(await accessFromEnv(pool(true) as never, {}), {
    ownerUserId: undefined,
    isolated: true,
  });
});

test('a read tool runs as the caller; a write tool is left to the transaction that already names the caller', async () => {
  const seen: Array<string | undefined> = [];
  const make = (access: 'read' | 'write') => ({
    access,
    run: async () => {
      seen.push(currentUserId());
      return { result: 'ok' };
    },
  });
  const [read, write] = toolsAsCaller([make('read'), make('write')]);
  const context = { db: {}, caller: { owner: 'user-7' } };
  type Run = (input: unknown, context: unknown) => Promise<unknown>;
  await (read?.run as unknown as Run)({}, context);
  await (write?.run as unknown as Run)({}, context);
  assert.deepEqual(seen, ['user-7', undefined]);
});

test('a tool call for another user is refused while the role skips row-level security', async () => {
  const ran: string[] = [];
  const make = (access: 'read' | 'write') => ({
    access,
    run: async () => {
      ran.push(access);
      return { result: 'ok' };
    },
  });
  type Run = (input: unknown, context: unknown) => Promise<unknown>;
  const call = async (isolated: boolean, caller: string) => {
    const tools = toolsAsCaller([make('read'), make('write')], { ownerUserId: 'owner', isolated });
    for (const tool of tools) {
      const context = { db: {}, caller: { owner: caller } };
      await (tool.run as unknown as Run)({}, context);
    }
  };
  for (const access of ['read', 'write'] as const) {
    const [tool] = toolsAsCaller([make(access)], { ownerUserId: 'owner', isolated: false });
    const context = { db: {}, caller: { owner: 'other' } };
    await assert.rejects(async () => (tool?.run as unknown as Run)({}, context), { status: 403 });
  }
  assert.deepEqual(ran, [], 'a refused tool never runs');
  await call(false, 'owner');
  await call(true, 'other');
  assert.deepEqual(ran, ['read', 'write', 'read', 'write']);
});

test('an owner-only path is refused to another user in any letter case', () => {
  const access = { ownerUserId: 'owner', isolated: true };
  const ask = (user: string, path: string) => {
    let status = 200;
    const res = {
      status(code: number) {
        status = code;
        return res;
      },
      json: () => res,
    };
    userScope(access)({ path, user: { id: user } } as never, res as never, () => undefined);
    return status;
  };
  for (const path of ['/Level', '/LEVEL/setup', '/Backup/Restore']) {
    assert.equal(ask('other', path), 403, path);
    assert.equal(ask('owner', path), 200, path);
  }
});
