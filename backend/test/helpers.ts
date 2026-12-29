import type { Server } from 'node:http';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';

// A shared machine's TEST_DATABASE_URL may name another project's test database (this PC had
// study_test). DB tests run only against health_test, so they never write elsewhere and never pass
// without checking this app's schema; otherwise node:test shows them skipped with this reason (#52).
export function testDatabaseSkip(url: string | undefined): false | string {
  let name = '';
  if (url) {
    try {
      name = new URL(url).pathname.slice(1);
    } catch {
      // Node's error carries the whole value (input), password included, and prints it; no cause.
      throw new Error(
        'TEST_DATABASE_URL cannot be read as an address (the value may contain a password, so it is not shown).',
      );
    }
  }
  return name === 'health_test'
    ? false
    : `Not the dedicated health_test database: ${name || 'none'}`;
}

/**
 * Runs `run` with a stand-in pool whose queries all go through one REPEATABLE READ transaction,
 * rolled back at the end (#137; issue #134 / PR #136 did the same inline for one read).
 * Other test files write at the same time. Inside the snapshot their later commits are invisible,
 * and rows written here get sequence values after every row the snapshot can see, so they are the
 * newest it holds.
 * A route's own transaction (`pool.connect()`, then any `BEGIN …` such as snapshotRead, then COMMIT
 * or ROLLBACK) becomes a savepoint of its own, so it runs as usual inside the snapshot. Its options
 * are dropped: the isolation level is the snapshot's, and READ ONLY is not enforced, so a write in a
 * read-only route would pass here. Requests must go one at a time: there is one connection.
 */
export async function inSnapshot(pool: Pool, run: (snapshot: Pool) => Promise<void>) {
  const client = await pool.connect();
  // Open savepoints, innermost last. Each has its own name, so a leftover cannot be released instead.
  const open: string[] = [];
  let count = 0;
  const send = client.query.bind(client) as (...args: unknown[]) => Promise<unknown>;
  // Async, so a mistake here rejects like a failed query and the app's .catch() still sees it.
  const query = async (text: unknown, ...rest: unknown[]) => {
    if (typeof text !== 'string') return send(text, ...rest);
    const word = text.trim().split(/\s+/)[0]!.toUpperCase();
    // The snapshot already has its isolation level: a route's SET TRANSACTION would fail after a query.
    if (word === 'SET' && text.trim().toUpperCase().startsWith('SET TRANSACTION'))
      return send('SELECT 1');
    if (word === 'BEGIN' || word === 'START') {
      const name = `app_transaction_${(count += 1)}`;
      const result = await send(`SAVEPOINT ${name}`);
      // Only once it exists, so a failed BEGIN leaves no name for a later ROLLBACK to aim at.
      open.push(name);
      return result;
    }
    if (word === 'COMMIT' || word === 'END' || word === 'ROLLBACK' || word === 'ABORT') {
      const name = open.pop();
      if (!name) throw new Error(`inSnapshot: ${word} without a transaction`);
      return send(
        word === 'COMMIT' || word === 'END'
          ? `RELEASE SAVEPOINT ${name}`
          : `ROLLBACK TO SAVEPOINT ${name}; RELEASE SAVEPOINT ${name}`,
      );
    }
    return send(text, ...rest);
  };
  const inner = { query, release: () => undefined };
  const snapshot = { query, connect: () => Promise.resolve(inner) } as unknown as Pool;
  let broken: Error | undefined;
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await run(snapshot);
  } finally {
    // A lost connection fails the rollback too. The client still goes back, or pool.end() waits,
    // but marked broken so the pool drops it instead of handing it out again.
    await client.query('ROLLBACK').catch((error: Error) => (broken = error));
    client.release(broken);
  }
}

// Ports fetch() refuses with "bad port" (Fetch standard, 1024 and up). Windows can hand them out when
// its dynamic range starts low, which made tests fail now and then.
const fetchBlockedPorts = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669,
  6679, 6697, 10080,
]);

export async function listenForFetch(app: ReturnType<typeof createApp>) {
  for (;;) {
    const server: Server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No TCP address');
    if (!fetchBlockedPorts.has(address.port)) return { server, port: address.port };
    await new Promise((resolve) => server.close(resolve));
  }
}

export async function withApi(
  pool: Pool,
  run: (
    call: (
      path: string,
      init?: { method: string; body?: unknown; headers?: Record<string, string> },
    ) => Promise<{ status: number; data: Record<string, unknown> }>,
  ) => Promise<void>,
  options: Parameters<typeof createApp>[1] = {},
) {
  const { server, port } = await listenForFetch(createApp(pool, options));
  try {
    await run(async (path, init) => {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        method: init?.method ?? 'GET',
        headers: {
          ...(init?.body === undefined ? {} : { 'content-type': 'application/json' }),
          ...init?.headers,
        },
        ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      });
      // A 204 has no body to read.
      const text = await response.text();
      return {
        status: response.status,
        data: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
      };
    });
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

/** Stores a food for a test, as a migration would; no route adds one (#531). Resolves to its id. */
export async function insertFood(
  pool: Pool,
  food: {
    name: string;
    brand?: string | undefined;
    servingSize?: number;
    servingUnit?: string;
    calories?: number | null;
    isJunk?: boolean;
  } & Partial<Record<'carbs' | 'protein' | 'fat' | 'sugars' | 'sodium', number>>,
) {
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO foods (name, brand, serving_size, serving_unit, calories, carbs, protein, fat, sugars,
       sodium, is_junk)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [
      food.name,
      food.brand ?? null,
      food.servingSize ?? 100,
      food.servingUnit ?? 'g',
      food.calories ?? null,
      food.carbs ?? null,
      food.protein ?? null,
      food.fat ?? null,
      food.sugars ?? null,
      food.sodium ?? null,
      food.isJunk ?? false,
    ],
  );
  return Number(at(rows, 0).id);
}

/** The item at `index` of a list a test expects to be long enough; fails the test with a clear message if it is not. */
export function at<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined)
    throw new Error(`Expected an item at index ${index}, the list has ${list.length}`);
  return item;
}
