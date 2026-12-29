import express, { Router } from 'express';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod/v4';

import { type Db, inTransaction, snapshotRead } from './db.js';
import { HttpError, MAX_ISSUES } from './standard/http.js';
import { currentIsOwner } from './user-scope.js';

// A full JSON backup of every table and a restore from it (#429). The table list is read from the database, never
// written here, so a table a later migration adds is in the backup without a code change. Rows travel as the JSON
// PostgreSQL itself makes (to_jsonb) and go back with jsonb_populate_recordset, so every column type round-trips as
// it is stored. Medical details are sensitive: nothing here logs a row, and the file is sent with no-store.

/** The kind of file, checked on restore so another app's JSON is refused at once. */
const backupApp = 'health-log';

/** Tables the migration runner owns: restoring them would break the next deploy's bookkeeping. */
const skipped = ['schema_migrations'];

/** A restore body can be larger than the 256 kb other routes take; the proxy in front sets its own limit. */
const restoreLimit = '8mb';

// The signed-in user of this connection (the id the request's pool set), or 'local' like the default of every user_id
// column (#422). The backup and the restore name it themselves, so they never depend on row-level security alone.
const me = "coalesce(nullif(current_setting('app.user_id', true), ''), 'local')";

const hasUser = (columns: Column[] | undefined) =>
  (columns ?? []).some((column) => column.name === 'user_id');

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

type Column = { name: string; generated: boolean; sequence: boolean };
type Layout = {
  tables: string[];
  columns: Map<string, Column[]>;
  /** Per table, the columns that hold the id of a food. */
  foodColumns: Map<string, string[]>;
};

/** The shared table that other users' rows point at: restored by adding, never by emptying it. */
const sharedCatalog = 'foods';

/** Every table in the current schema except the migration bookkeeping, parents before the tables that refer to them. */
export async function readLayout(db: Db): Promise<Layout> {
  const tableRows = await db.query<{ name: string }>(
    `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name <> ALL($1)
     ORDER BY table_name`,
    [skipped],
  );
  const names = tableRows.rows.map((row) => row.name);
  const columns = new Map<string, Column[]>(names.map((name) => [name, []]));
  const columnRows = await db.query<{
    table: string;
    name: string;
    generated: boolean;
    sequence: boolean;
  }>(
    `SELECT c.table_name AS "table", c.column_name AS name, c.is_generated = 'ALWAYS' AS generated,
        pg_get_serial_sequence(quote_ident(c.table_name), c.column_name) IS NOT NULL AS sequence
     FROM information_schema.columns c
     WHERE c.table_schema = current_schema() AND c.table_name = ANY($1)
     ORDER BY c.table_name, c.ordinal_position`,
    [names],
  );
  for (const row of columnRows.rows) {
    columns.get(row.table)?.push({
      name: row.name,
      generated: row.generated,
      sequence: row.sequence,
    });
  }

  // child -> parents, for the foreign keys between two different backed-up tables.
  const parents = new Map<string, Set<string>>(names.map((name) => [name, new Set()]));
  const foodColumns = new Map<string, string[]>();
  const keys = await db.query<{ child: string; parent: string; column: string }>(
    `SELECT k.conrelid::regclass::text AS child, k.confrelid::regclass::text AS parent, a.attname AS "column"
     FROM pg_constraint k
     JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
     WHERE k.contype = 'f' AND k.connamespace = current_schema()::regnamespace`,
  );
  for (const { child, parent, column } of keys.rows) {
    const bare = (table: string) => table.replace(/^.*\./, '').replaceAll('"', '');
    if (child !== parent) parents.get(bare(child))?.add(bare(parent));
    if (bare(parent) === sharedCatalog)
      foodColumns.set(bare(child), [...(foodColumns.get(bare(child)) ?? []), column]);
  }
  const ordered: string[] = [];
  const pending = new Set(names);
  while (pending.size > 0) {
    const ready = [...pending].filter((name) =>
      [...(parents.get(name) ?? [])].every((parent) => !pending.has(parent)),
    );
    if (ready.length === 0) throw new Error('Tables refer to each other in a circle');
    for (const name of ready) {
      ordered.push(name);
      pending.delete(name);
    }
  }
  return { tables: ordered, columns, foodColumns };
}

/** The newest applied migration: a backup restores only into the same schema. */
async function schemaVersion(db: Db) {
  const { rows } = await db.query<{ name: string | null }>(
    'SELECT max(name) AS name FROM schema_migrations',
  );
  return rows[0]?.name ?? '';
}

type Backup = {
  app: string;
  schemaVersion: string;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
};

/** Reads every table at one moment (a repeatable-read snapshot), so related tables agree. */
export async function makeBackup(pool: Pool): Promise<Backup> {
  return inTransaction(
    pool,
    async (client) => {
      const layout = await readLayout(client);
      const tables: Backup['tables'] = {};
      for (const table of [...layout.tables].sort()) {
        // A table of user data holds the signed-in user's rows, without the user_id (every row belongs to whoever
        // restores it). A shared table (the Level module) is the owner's alone (#422).
        const scoped = hasUser(layout.columns.get(table));
        if (!scoped && !currentIsOwner()) {
          tables[table] = [];
          continue;
        }
        const { rows } = await client.query<{ rows: Record<string, unknown>[] }>(
          scoped
            ? `SELECT coalesce(jsonb_agg(to_jsonb(t) - 'user_id'), '[]'::jsonb) AS rows FROM ${quote(table)} t WHERE t.user_id = ${me}`
            : `SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) AS rows FROM ${quote(table)} t`,
        );
        tables[table] = rows[0]?.rows ?? [];
      }
      return {
        app: backupApp,
        schemaVersion: await schemaVersion(client),
        exportedAt: new Date().toISOString(),
        tables,
      };
    },
    { setup: snapshotRead },
  );
}

export const restoreInput = z.object(
  {
    app: z.literal(backupApp, { error: 'This file is not a health-log backup' }),
    schemaVersion: z.string({ error: 'The backup has no schema version' }).min(1),
    exportedAt: z.string().optional(),
    tables: z.record(
      z.string(),
      z.array(z.record(z.string(), z.unknown(), { error: 'Each row must be an object' }), {
        error: 'Each table must be a list of rows',
      }),
      { error: 'The backup has no tables' },
    ),
  },
  { error: 'This file is not a health-log backup' },
);
export type RestoreInput = z.infer<typeof restoreInput>;

/** Messages that name the table, row and column, so the person can find the fault in the file. */
function layoutProblems(input: RestoreInput, layout: Layout, version: string) {
  const problems: string[] = [];
  if (input.schemaVersion !== version) {
    problems.push(
      `schemaVersion: the backup is from schema ${input.schemaVersion}, this app is at ${version}`,
    );
    return problems;
  }
  for (const table of Object.keys(input.tables)) {
    if (!layout.columns.has(table)) problems.push(`tables.${table}: unknown table`);
  }
  for (const table of layout.tables) {
    const rows = input.tables[table];
    if (!rows) {
      problems.push(`tables.${table}: missing`);
      continue;
    }
    // A file's own user_id is ignored: every row belongs to the user who restores it (#422).
    const known = new Set((layout.columns.get(table) ?? []).map((column) => column.name));
    known.add('user_id');
    rows.forEach((row, index) => {
      for (const key of Object.keys(row)) {
        if (!known.has(key)) problems.push(`tables.${table}.${index}.${key}: unknown column`);
      }
    });
  }
  return problems;
}

const toProblem = (problems: string[]) =>
  new HttpError(
    400,
    [
      ...problems.slice(0, MAX_ISSUES),
      ...(problems.length > MAX_ISSUES ? [`and ${problems.length - MAX_ISSUES} more`] : []),
    ].join(', '),
  );

/** A database refusal of one table's rows, as a message that names the table and column but never the data. */
function rowsProblem(table: string, error: unknown) {
  const { code, column } = (error ?? {}) as { code?: unknown; column?: unknown };
  const where = typeof column === 'string' ? `.${column}` : '';
  if (code === '23502') return `tables.${table}${where}: a value is required`;
  if (code === '23503') return `tables.${table}: a row refers to a row that is not in the backup`;
  if (code === '23505') return `tables.${table}: two rows have the same key`;
  if (code === '23514') return `tables.${table}: a value is not allowed`;
  if (typeof code === 'string' && /^2[23]/.test(code))
    return `tables.${table}: a value has an invalid format`;
  return null;
}

async function insertRows(
  client: PoolClient,
  table: string,
  columns: Column[],
  rows: unknown[],
  upsertById = false,
) {
  if (rows.length === 0) return;
  // user_id is always the signed-in user, whatever the file says. It is written here and not left to the column's
  // default, because a table may have none (user_settings, #528).
  const written = columns.filter((column) => !column.generated);
  const list = written.map((column) => quote(column.name)).join(', ');
  const values = written
    .map((column) => (column.name === 'user_id' ? me : quote(column.name)))
    .join(', ');
  const target = quote(table);
  await client.query(
    `INSERT INTO ${target} (${list}) OVERRIDING SYSTEM VALUE
     SELECT ${values} FROM jsonb_populate_recordset(NULL::${target}, $1::jsonb)${
       upsertById
         ? ` ON CONFLICT (id) DO UPDATE SET ${list
             .split(', ')
             .filter((c) => c !== '"id"')
             .map((c) => `${c} = EXCLUDED.${c}`)
             .join(', ')}`
         : ''
     }`,
    [JSON.stringify(rows)],
  );
}

type Row = Record<string, unknown>;

/**
 * Gives each food of the file the id it has in this database (#539). A database that was rebuilt holds the same foods
 * under other ids, and (name, brand) is unique, so a food is matched by that pair and never by its id. A food this
 * database does not have keeps its id when that is free and gets a new one when another food holds it.
 * Returns the rows with their new ids and the map from the file's id to the new one.
 */
async function matchFoods(client: PoolClient, rows: Row[]) {
  const foods = quote(sharedCatalog);
  const found = await client.query<{ row: number; target: string | null; taken: boolean }>(
    `SELECT (f.n - 1)::int AS row, t.id::text AS target,
        EXISTS (SELECT 1 FROM ${foods} o WHERE o.id = f.id) AS taken
     FROM (SELECT e.n, r.id, r.name, r.brand
           FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS e (value, n),
             jsonb_populate_record(NULL::${foods}, e.value) AS r) f
     LEFT JOIN ${foods} t ON t.name = f.name AND COALESCE(t.brand, '') = COALESCE(f.brand, '')
     ORDER BY f.n`,
    [JSON.stringify(rows)],
  );
  const fileIds = new Set(rows.map((row) => String(row['id'])));
  const homeless = found.rows.filter((row) => row.target === null && row.taken).length;
  // The sequence may run into ids the file uses itself, so enough are taken to skip all of those.
  const fresh =
    homeless === 0
      ? []
      : (
          await client.query<{ id: string }>(
            `SELECT nextval(pg_get_serial_sequence($1, 'id'))::text AS id FROM generate_series(1, $2::int)`,
            [foods, homeless + fileIds.size],
          )
        ).rows
          .map((row) => row.id)
          .filter((id) => !fileIds.has(id));
  const ids = new Map<string, unknown>();
  const used = new Set<string>();
  const placed = found.rows.map(({ row, target, taken }) => {
    const food = rows[row]!;
    const id = target ?? (taken ? fresh.shift() : food['id']);
    // The insert reports a food without an id; it is not a duplicate.
    if (id === undefined || id === null) return food;
    // Two rows with one id, or with one name and brand, would silently become one food.
    if (ids.has(String(food['id'])) || used.has(String(id)))
      throw new HttpError(400, `tables.${sharedCatalog}: two rows have the same key`);
    ids.set(String(food['id']), id);
    used.add(String(id));
    return { ...food, id };
  });
  return { rows: placed, ids };
}

/** The rows with every food id replaced by the one from `matchFoods`. */
function pointAtFoods(table: string, rows: Row[], columns: string[], ids: Map<string, unknown>) {
  if (columns.length === 0) return rows;
  return rows.map((row) => {
    const moved = { ...row };
    for (const column of columns) {
      const old = row[column];
      if (old === undefined || old === null) continue;
      // Left as it is, the id could belong to some other food of this database.
      if (!ids.has(String(old)))
        throw new HttpError(
          400,
          `tables.${table}.${column}: a row refers to a row that is not in the backup`,
        );
      moved[column] = ids.get(String(old));
    }
    return moved;
  });
}

/**
 * Replaces every table with the file's rows in one transaction: a file that fails anywhere changes nothing.
 * Returns how many rows each table now holds.
 */
async function restoreBackup(pool: Pool, input: RestoreInput) {
  return inTransaction(pool, async (client) => {
    const layout = await readLayout(client);
    const problems = layoutProblems(input, layout, await schemaVersion(client));
    if (problems.length > 0) throw toProblem(problems);
    // Replace this user's rows, children before the tables they point to; the shared tables (the Level module, the
    // owner's alone) are emptied as before. Other users' rows stay (#422).
    // foods is shared too, but other users' meals point at it, so it is never emptied: the file's foods are added,
    // or overwrite the food with the same name and brand (matchFoods).
    const shared = layout.tables.filter(
      (table) => !hasUser(layout.columns.get(table)) && table !== sharedCatalog,
    );
    for (const table of [...layout.tables].reverse()) {
      if (hasUser(layout.columns.get(table))) {
        await client.query(`DELETE FROM ${quote(table)} WHERE user_id = ${me}`);
      }
    }
    if (shared.length > 0) await client.query(`TRUNCATE ${shared.map(quote).join(', ')}`);
    const counts: Record<string, number> = {};
    let foodIds = new Map<string, unknown>();
    for (const table of layout.tables) {
      const columns = layout.columns.get(table) ?? [];
      let rows = input.tables[table] ?? [];
      // A refused table becomes one named problem; the transaction's rollback undoes everything before it.
      try {
        if (table === sharedCatalog) ({ rows, ids: foodIds } = await matchFoods(client, rows));
        else rows = pointAtFoods(table, rows, layout.foodColumns.get(table) ?? [], foodIds);
        await insertRows(client, table, columns, rows, table === sharedCatalog);
      } catch (error) {
        const problem = rowsProblem(table, error);
        if (problem) throw new HttpError(400, problem);
        throw error;
      }
      counts[table] = rows.length;
      // Identity and serial columns continue after the largest restored id, so the next insert cannot collide. The
      // sequence is only raised, never lowered: another user's rows may hold higher ids that this user cannot see.
      for (const column of columns.filter((item) => item.sequence)) {
        await client.query(
          `SELECT setval(seq.name::regclass, top.m) FROM (SELECT pg_get_serial_sequence($1, $2) AS name) seq,
             (SELECT max(${quote(column.name)}) AS m FROM ${quote(table)}) top
           WHERE top.m IS NOT NULL AND top.m >= coalesce((SELECT last_value FROM pg_sequences
             WHERE quote_ident(schemaname) || '.' || quote_ident(sequencename) = seq.name), 0)`,
          [quote(table), column.name],
        );
      }
    }
    return counts;
  });
}

export function backupRouter(pool: Pool) {
  const router = Router();

  router.get('/', async (_req, res) => {
    const backup = await makeBackup(pool);
    // A file with medical details must not be kept by a browser or a proxy.
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type('application/json; charset=utf-8');
    res.attachment(`health-log-backup-${backup.exportedAt.slice(0, 10)}.json`);
    res.send(JSON.stringify(backup));
  });

  // The app-wide parser stops at 256 kb and skips this path (app.ts); a backup needs more room.
  router.post('/restore', express.json({ limit: restoreLimit }), async (req, res) => {
    const input = restoreInput.parse(req.body);
    const tables = await restoreBackup(pool, input);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ tables });
  });

  return router;
}
