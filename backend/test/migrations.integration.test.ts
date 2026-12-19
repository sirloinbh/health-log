import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { Client } from 'pg';

import {
  checksum,
  migrate as runMigrate,
  type Migration,
  readMigrations,
} from '../src/standard/migrations.js';
import { testDatabaseSkip } from './helpers.js';

// The runner takes the app's advisory lock key; tests use their own.
const lockKey = 581_900;
const migrate = (db: Parameters<typeof runMigrate>[0], files: Migration[]) =>
  runMigrate(db, files, lockKey);

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);
const dir = fileURLToPath(new URL('../../database/migrations/', import.meta.url));
const backend = fileURLToPath(new URL('../', import.meta.url));
const run = promisify(execFile);

// #53. Each test works in its own schema, an empty database as far as the migrations can tell,
// so health_test and the tables other test files use in parallel are left alone.
async function withEmptySchema(
  name: string,
  body: (client: Client, schema: string) => Promise<void>,
) {
  const schema = `migrate_${name}_${process.pid}`;
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    await body(client, schema);
  } finally {
    // A cleanup failure on a broken connection must not hide the error that broke it.
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => undefined);
    await client.end().catch(() => undefined);
  }
}

async function tables(client: Client, schema: string) {
  const { rows } = await client.query<{ name: string }>(
    `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = $1 AND table_type = 'BASE TABLE' ORDER BY table_name`,
    [schema],
  );
  return rows.map((row) => row.name);
}

// Every row of every app table, so a second run that adds, drops or changes data shows up.
async function snapshot(client: Client, schema: string) {
  const result: Record<string, string[]> = {};
  for (const table of await tables(client, schema)) {
    if (table === 'schema_migrations') continue;
    const { rows } = await client.query<{ row: string }>(
      `SELECT t::text AS row FROM ${table} t ORDER BY 1`,
    );
    result[table] = rows.map((row) => row.row);
  }
  return result;
}

const recorded = async (client: Client) =>
  (
    await client.query<{ name: string }>('SELECT name FROM schema_migrations ORDER BY name')
  ).rows.map((row) => row.name);

test(
  'migrations apply to an empty database and running again changes nothing',
  { skip },
  async (t) => {
    const files = await readMigrations(dir);
    const names = files.map((file) => file.name);
    await withEmptySchema('apply', async (client, schema) => {
      await t.test('every file is applied in order and recorded', async () => {
        assert.ok(names.length >= 9);
        assert.deepEqual(await migrate(client, files), names);
        const found = await tables(client, schema);
        for (const table of [
          'app_settings',
          'foods',
          'meal_entries',
          'day_checks',
          'schema_migrations',
        ])
          assert.ok(found.includes(table), table);
        assert.deepEqual(await recorded(client), names);
      });

      await client.query(
        `INSERT INTO day_checks (record_date, diet_level, sleep_good, memo)
       VALUES ('1990-06-01', 'kept', NULL, U&'\\BA54\\BAA8')`,
      );
      const before = await snapshot(client, schema);
      assert.ok((before['foods']?.length ?? 0) > 0, 'seeded foods are part of the snapshot');

      await t.test('running again applies nothing and keeps the data', async () => {
        assert.deepEqual(await migrate(client, files), []);
        assert.deepEqual(await snapshot(client, schema), before);
      });

      // An empty Docker volume runs every file from /docker-entrypoint-initdb.d without a history
      // table, and the first deploy then runs the runner on top of it. Files before the per-user migration (038)
      // can run again on such a database; the files from 038 on are applied once, on top (#422): the seed files before
      // it name the old key of foods in their ON CONFLICT, which 038 replaces.
      await t.test('a database set up before the history takes every file once more', async () => {
        const perUser = names.indexOf('038_user_scope.sql');
        const legacy = files.slice(0, perUser);
        await withEmptySchema('legacy', async (old, oldSchema) => {
          await migrate(old, legacy);
          await old.query('DROP TABLE schema_migrations');
          const first = await snapshot(old, oldSchema);
          assert.deepEqual(await migrate(old, files), names);
          assert.deepEqual(await recorded(old), names);
          const after = await snapshot(old, oldSchema);
          assert.equal(after['foods']?.length, first['foods']?.length);
        });
      });

      await t.test('a changed file stops before anything runs', async () => {
        const changed = files.map((file, index) =>
          index === 0 ? { ...file, sql: 'SELECT 2', checksum: checksum('SELECT 2') } : file,
        );
        const extra = { name: '900_new.sql', sql: 'SELECT 1', checksum: checksum('SELECT 1') };
        await assert.rejects(migrate(client, [...changed, extra]), /was changed: 001_initial\.sql/);
        assert.deepEqual(await recorded(client), names, 'the new file did not run');
      });

      // Files added after this PR (010 and later) are picked up by name order alone.
      await t.test(
        'a later file runs alone; a failing one rolls back and names itself',
        async () => {
          const later = (name: string, sql: string) => ({ name, sql, checksum: checksum(sql) });
          const good = later('900_good.sql', 'CREATE TABLE migrate_good (id int)');
          const bad = later(
            '901_bad.sql',
            'CREATE TABLE migrate_partial (id int); SELECT no_such_column FROM migrate_partial',
          );
          await assert.rejects(
            migrate(client, [...files, good, bad]),
            /901_bad\.sql failed to apply/,
          );
          const found = await tables(client, schema);
          assert.ok(found.includes('migrate_good'), 'the earlier file stays');
          assert.ok(!found.includes('migrate_partial'), 'the failed file left nothing');
          const fixed = later('901_bad.sql', 'CREATE TABLE migrate_partial (id int)');
          assert.deepEqual(await migrate(client, [...files, good, fixed]), ['901_bad.sql']);
        },
      );
    });
  },
);

// Old rows are mapped, and the legacy column stays so every file can run again (#370).
test('migration 028 maps old diet_kept rows to diet levels', { skip }, async () => {
  const files = await readMigrations(dir);
  await withEmptySchema('diet_level', async (client) => {
    await migrate(
      client,
      files.filter((candidate) => candidate.name < '028_'),
    );
    await client.query(
      `INSERT INTO day_checks (record_date, diet_kept, sleep_good, memo) VALUES
       ('1990-07-01', true, NULL, NULL), ('1990-07-02', false, NULL, NULL),
       ('1990-07-03', NULL, true, NULL), ('1990-07-04', NULL, NULL, 'note')`,
    );
    // Later files (029 drops the meal slot) are applied by their own tests.
    assert.deepEqual(
      await migrate(
        client,
        files.filter((candidate) => candidate.name < '029_'),
      ),
      ['028_diet_level.sql'],
    );
    const { rows } = await client.query<{ date: string; level: string | null }>(
      `SELECT to_char(record_date, 'YYYY-MM-DD') AS date, diet_level AS level
       FROM day_checks ORDER BY record_date`,
    );
    assert.deepEqual(rows, [
      { date: '1990-07-01', level: 'kept' },
      { date: '1990-07-02', level: 'overate' },
      { date: '1990-07-03', level: null },
      { date: '1990-07-04', level: null },
    ]);
    await assert.rejects(
      client.query(`INSERT INTO day_checks (record_date, diet_level) VALUES ('1990-07-05', 'bad')`),
    );
    await assert.rejects(
      client.query(`INSERT INTO day_checks (record_date) VALUES ('1990-07-06')`),
      'an empty row is still refused',
    );
  });
});

// Water cups cannot be mapped to a level, so 030 deletes them and keeps the caffeine rows (#371).
test('migration 030 deletes water rows and refuses new ones', { skip }, async () => {
  const files = await readMigrations(dir);
  await withEmptySchema('water_level', async (client) => {
    await migrate(
      client,
      files.filter((candidate) => candidate.name < '030_'),
    );
    await client.query(
      `INSERT INTO intake_entries (record_date, kind, amount) VALUES
       ('1990-08-01', 'water', 250), ('1990-08-01', 'coffee', 95), ('1990-08-02', 'water', 250)`,
    );
    assert.deepEqual(
      await migrate(
        client,
        files.filter((candidate) => candidate.name < '031_'),
      ),
      ['030_water_level.sql'],
    );
    const { rows } = await client.query<{ kind: string }>('SELECT kind FROM intake_entries');
    assert.deepEqual(rows, [{ kind: 'coffee' }]);
    await assert.rejects(
      client.query(
        `INSERT INTO intake_entries (record_date, kind, amount) VALUES ('1990-08-03', 'water', 250)`,
      ),
    );
    await client.query(
      `INSERT INTO day_checks (record_date, water_level) VALUES ('1990-08-03', 'little')`,
    );
    await assert.rejects(
      client.query(
        `INSERT INTO day_checks (record_date, water_level) VALUES ('1990-08-04', 'lots')`,
      ),
    );
  });
});

// The last meal goal has nothing left to judge, so 033 deletes its rows and refuses new ones (#374).
test('migration 033 deletes last meal goals and keeps the others', { skip }, async () => {
  const files = await readMigrations(dir);
  await withEmptySchema('last_meal_goal', async (client) => {
    await migrate(
      client,
      files.filter((candidate) => candidate.name < '033_'),
    );
    await client.query(
      `INSERT INTO goals (item, effective_from, target) VALUES
       ('calories', '1990-09-01', 2000), ('last_meal', '1990-09-01', 1260),
       ('last_meal', '1990-09-10', NULL)`,
    );
    assert.deepEqual(
      await migrate(
        client,
        files.filter((candidate) => candidate.name < '034_'),
      ),
      ['033_remove_last_meal_goal.sql'],
    );
    const { rows } = await client.query<{ item: string }>('SELECT item FROM goals');
    assert.deepEqual(rows, [{ item: 'calories' }]);
    await assert.rejects(
      client.query(
        `INSERT INTO goals (item, effective_from, target) VALUES ('last_meal', '1990-09-02', 1260)`,
      ),
    );
    await client.query(
      `INSERT INTO goals (item, effective_from, target) VALUES ('sleep', '1990-09-02', 420)`,
    );
    await assert.rejects(
      client.query(
        `INSERT INTO goals (item, effective_from, target) VALUES ('sleep', '1990-09-03', 30)`,
      ),
    );
  });
});

// Old habit rows are converted to the yes/no checks and the old tables go (#372).
test(
  'migration 032 converts habit rows to checks and drops the habit tables',
  { skip },
  async () => {
    const files = await readMigrations(dir);
    await withEmptySchema('habit_checks', async (client) => {
      await migrate(
        client,
        files.filter((candidate) => candidate.name < '032_'),
      );
      await client.query(
        `INSERT INTO habit_days (record_date, cigarettes, drinks_recorded) VALUES
       ('1990-09-01', 5, true), ('1990-09-02', 0, true), ('1990-09-03', NULL, true),
       ('1990-09-04', 3, false), ('1990-09-05', 0, false)`,
      );
      await client.query(
        `INSERT INTO habit_drinks (record_date, position, kind, unit, amount)
       VALUES ('1990-09-01', 0, 'soju', 'bottle', 1)`,
      );
      // A day that already has a check keeps its other answers.
      await client.query(
        `INSERT INTO day_checks (record_date, diet_level) VALUES ('1990-09-04', 'kept')`,
      );
      assert.deepEqual(
        await migrate(
          client,
          files.filter((candidate) => candidate.name < '033_'),
        ),
        ['032_habit_checks.sql'],
      );
      const { rows } = await client.query(
        `SELECT to_char(record_date, 'YYYY-MM-DD') AS date, smoked, drank, diet_level AS diet
       FROM day_checks ORDER BY record_date`,
      );
      assert.deepEqual(rows, [
        { date: '1990-09-01', smoked: true, drank: true, diet: null },
        { date: '1990-09-02', smoked: false, drank: false, diet: null },
        { date: '1990-09-03', smoked: null, drank: false, diet: null },
        { date: '1990-09-04', smoked: true, drank: null, diet: 'kept' },
        { date: '1990-09-05', smoked: false, drank: null, diet: null },
      ]);
      const { rows: left } = await client.query(
        `SELECT to_regclass('habit_days') AS days, to_regclass('habit_drinks') AS drinks`,
      );
      assert.deepEqual(left, [{ days: null, drinks: null }]);
    });
  },
);

// The command a deploy runs (node dist/migrate.js is the build of this file).
test('the migrate command applies, then reports nothing to apply', { skip }, async () => {
  const names = (await readMigrations(dir)).map((file) => file.name);
  await withEmptySchema('command', async (client, schema) => {
    const target = new URL(url as string);
    target.searchParams.set('options', `-c search_path=${schema}`);
    const command = (...args: string[]) =>
      run(process.execPath, ['--import', 'tsx', 'src/migrate.ts', ...args], {
        cwd: backend,
        env: { ...process.env, DATABASE_URL: target.toString() },
      });

    const first = await command();
    assert.equal(first.stdout.trim(), `Applied: ${names.join(', ')}`);
    const second = await command();
    assert.equal(second.stdout.trim(), 'No pending migrations.');
    const status = await command('--status');
    assert.deepEqual(
      status.stdout.trim().split('\n'),
      names.map((name) => `applied  ${name}`),
    );
    assert.deepEqual(await recorded(client), names);
  });
});

// Old sleep answers are mapped, the sleep table and the sleep goal go (#373).
test(
  'migration 036 maps sleep_good, drops sleep_records and the sleep goal',
  { skip },
  async () => {
    const files = await readMigrations(dir);
    await withEmptySchema('sleep_level', async (client) => {
      await migrate(
        client,
        files.filter((candidate) => candidate.name < '036_'),
      );
      await client.query(
        `INSERT INTO day_checks (record_date, sleep_good, diet_level) VALUES
       ('1990-10-01', true, NULL), ('1990-10-02', false, NULL), ('1990-10-03', NULL, 'kept')`,
      );
      await client.query(
        `INSERT INTO goals (item, effective_from, target) VALUES ('sleep', '1990-10-01', 420), ('protein', '1990-10-01', 100)`,
      );
      assert.deepEqual(
        await migrate(
          client,
          files.filter((candidate) => candidate.name < '037_'),
        ),
        ['036_sleep_level.sql'],
      );
      const { rows } = await client.query(
        `SELECT to_char(record_date, 'YYYY-MM-DD') AS date, sleep_level AS level
       FROM day_checks ORDER BY record_date`,
      );
      assert.deepEqual(rows, [
        { date: '1990-10-01', level: 'good' },
        { date: '1990-10-02', level: 'short' },
        { date: '1990-10-03', level: null },
      ]);
      const gone = await client.query(`SELECT to_regclass('sleep_records') AS t`);
      assert.equal(gone.rows[0].t, null);
      const goals = await client.query(`SELECT item FROM goals`);
      assert.deepEqual(goals.rows, [{ item: 'protein' }]);
      await assert.rejects(
        client.query(
          `INSERT INTO day_checks (record_date, sleep_level) VALUES ('1990-10-04', 'x')`,
        ),
      );
    });
  },
);
