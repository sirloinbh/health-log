import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { at, testDatabaseSkip } from './helpers.js';
import { listenLocally } from './standard/api.js';

// project-standards#711: shared-ai calls the AI tool with a signed token; each call is checked for
// its scope and leaves one audit_log row.
const skip = testDatabaseSkip(process.env['TEST_DATABASE_URL']);
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
// One owner per run, so the audit rows of an earlier run on the same DB do not count.
const owner = `owner-${randomUUID()}`;
// project-standards#670, #822: a token names its tool ('@list' for the list) and has its own jti; the app requires both.
function token(scope: string, tool: string, key = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'EdDSA', typ: 'JWT' })}.${b64({ iss: 'shared-ai', aud: 'health-log', sub: owner, client: 'stdio', scope, tool, jti: randomUUID(), iat: now, exp: now + 60 })}`;
  return `${body}.${sign(null, Buffer.from(body), key).toString('base64url')}`;
}

test('AI tools: list_meals with scopes, signatures and audit rows', { skip }, async () => {
  const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
  const toolsPublicKey = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const server = createServer(createApp(pool, { toolsPublicKey }));
  const port = await listenLocally(server);
  const base = `http://127.0.0.1:${port}/internal/tools`;
  const call = (name: string, auth: string | null, body: unknown = {}) =>
    fetch(`${base}/${name}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      },
      body: JSON.stringify(body),
    });
  // Far from any real record; this test owns the day.
  const date = '1991-03-01';
  const name = `ai-tool-test-${randomUUID()}`;
  try {
    await pool.query('DELETE FROM meal_entries WHERE entry_date = $1', [date]);
    await pool.query(
      `INSERT INTO meal_entries (entry_date, servings, name, calories, is_junk)
       VALUES ($1, 1.5, $2, 200, false)`,
      [date, name],
    );

    await pool.query('DELETE FROM day_checks WHERE record_date = $1', [date]);
    await pool.query("INSERT INTO day_checks (record_date, sleep_level) VALUES ($1, 'short')", [
      date,
    ]);

    const listed = await fetch(base, {
      headers: { authorization: `Bearer ${token('health-log:read', '@list')}` },
    });
    assert.equal(listed.status, 200);
    const { tools } = (await listed.json()) as {
      tools: { name: string; annotations: { readOnlyHint: boolean } }[];
    };
    assert.deepEqual(
      tools.map((t) => [t.name, t.annotations.readOnlyHint]),
      [
        ['today_summary', true],
        ['list_meals', true],
      ],
    );

    assert.equal((await call('list_meals', null, { date })).status, 401);
    assert.equal(
      (
        await call(
          'list_meals',
          token('health-log:read', 'list_meals', generateKeyPairSync('ed25519').privateKey),
          { date },
        )
      ).status,
      401,
    );
    assert.equal(
      (await call('list_meals', token('health-log:write', 'list_meals'), { date })).status,
      403,
    );

    const read = await call('list_meals', token('health-log:read', 'list_meals'), { date });
    assert.equal(read.status, 200);
    const { result } = (await read.json()) as {
      result: {
        entries: { name: string; servings: number; calories: number }[];
        totals: { calories: { value: number } };
      };
    };
    assert.equal(result.entries.length, 1);
    assert.equal(at(result.entries, 0).name, name);
    assert.equal(at(result.entries, 0).calories, 300);
    assert.equal(result.totals.calories.value, 300);
    assert.equal(
      (await call('list_meals', token('health-log:read', 'list_meals'), { date: '1991-13-45' }))
        .status,
      400,
    );

    // #524: the tool runs its real queries on the migrated tables, not only the formatter.
    const today = await call('today_summary', token('health-log:read', 'today_summary'), { date });
    assert.equal(today.status, 200);
    assert.deepEqual(((await today.json()) as { result: unknown }).result, {
      date,
      headline: '1 meal item',
      items: [
        { label: 'Calories', value: '300 kcal' },
        { label: 'Sleep', value: 'Slept little' },
      ],
      empty: false,
      path: '/',
    });

    // #537: unknown calories are never 0, and a total that leaves an item out says so.
    const caloriesNow = async () => {
      const auth = token('health-log:read', 'today_summary');
      const { result } = (await (await call('today_summary', auth, { date })).json()) as {
        result: { items: { label: string; value: string }[] };
      };
      return result.items.find((item) => item.label === 'Calories')?.value;
    };
    await pool.query(
      'INSERT INTO meal_entries (entry_date, servings, name, calories) VALUES ($1, 1, $2, NULL)',
      [date, name],
    );
    assert.equal(await caloriesNow(), '300 kcal or more');
    await pool.query('DELETE FROM meal_entries WHERE entry_date = $1 AND calories IS NOT NULL', [
      date,
    ]);
    assert.equal(await caloriesNow(), 'Unknown');

    const rows = (
      await pool.query(
        "SELECT action,result,tool,entity,client,actor_type FROM audit_log WHERE actor_type='ai-tool' AND actor_id=$1 ORDER BY id",
        [owner],
      )
    ).rows;
    assert.deepEqual(
      rows.map((r) => [r.tool, r.action, r.result]),
      [
        ['list_meals', 'read', 'denied'],
        ['list_meals', 'read', 'ok'],
        ['list_meals', 'read', 'error'],
        ['today_summary', 'read', 'ok'],
        ['today_summary', 'read', 'ok'],
        ['today_summary', 'read', 'ok'],
      ],
    );
    assert.equal(rows[1].entity, 'meal_entry');
    assert.equal(rows[1].client, 'stdio');
  } finally {
    await pool.query('DELETE FROM meal_entries WHERE entry_date = $1', [date]);
    await pool.query('DELETE FROM day_checks WHERE record_date = $1', [date]);
    server.close();
    await pool.end();
  }
});

test('AI tools are off without the shared-ai public key', { skip }, async () => {
  const pool = new Pool({ connectionString: process.env['TEST_DATABASE_URL'] });
  const server = createServer(createApp(pool));
  const port = await listenLocally(server);
  try {
    assert.equal((await fetch(`http://127.0.0.1:${port}/internal/tools`)).status, 404);
  } finally {
    server.close();
    await pool.end();
  }
});
