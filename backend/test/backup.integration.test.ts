import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { Pool } from 'pg';

import { makeBackup, readLayout } from '../src/backup.js';
import { operations } from '../src/openapi.js';
import { migrate, readMigrations } from '../src/standard/migrations.js';
import { testDatabaseSkip, withApi } from './helpers.js';
import { expectResponse } from './standard/response.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);
const dir = fileURLToPath(new URL('../../database/migrations/', import.meta.url));

// Restore empties every table, so each side works in its own schema of the test database (as
// migrations.integration does) and the tables other test files use in parallel are left alone.
const source = `backup_src_${process.pid}`;
const target = `backup_dst_${process.pid}`;

const open = (schema: string) =>
  new Pool({ connectionString: url, options: `-c search_path=${schema}` });

let admin: Pool;
let from: Pool;
let to: Pool;

// Tables the seed below leaves empty on purpose. A new table must be seeded below or listed here: the test
// "every table is seeded or listed as empty" fails until someone decides, so a new table cannot skip the round trip.
const emptyInSeed = [
  'app_settings',
  'audit_log',
  'goal_links',
  'goal_metrics',
  'goal_settings',
  'goals',
  'level_plans',
  'level_results',
  'meal_request_keys',
  'plan_revisions',
  'reminders_done',
  'sub_goals',
];

before(async () => {
  if (skip) return;
  admin = new Pool({ connectionString: url });
  for (const schema of [source, target]) {
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.query(`CREATE SCHEMA ${schema}`);
  }
  from = open(source);
  to = open(target);
  const files = await readMigrations(dir);
  for (const pool of [from, to]) {
    const client = await pool.connect();
    try {
      await migrate(client, files, 581_901);
    } finally {
      client.release();
    }
  }
  await from.query(
    `INSERT INTO body_records (record_date, weight_kg, body_fat_percent, memo)
     VALUES ('1991-05-04', 70.55, 18.25, '메모 "따옴표"'), ('1991-05-05', 69.9, NULL, NULL)`,
  );
  await from.query(
    `INSERT INTO day_checks (record_date, diet_level, water_level, smoked, drank, much_sugar, sleep_level, mood)
     VALUES ('1991-05-06', 'normal', 'little', false, true, false, 'short', 4)`,
  );
  await from.query(
    `INSERT INTO intake_entries (record_date, kind, amount, consumed_at)
     VALUES ('1991-05-07', 'tea', 40, '1991-05-07 13:05:00+09')`,
  );
  await from.query(`INSERT INTO symptom_notes (note_date, note) VALUES ('1991-05-09', 'ache')`);
  const visit = await from.query<{ id: number }>(
    `INSERT INTO clinic_visits (visit_date, clinic, reason, treatment, next_visit_on)
     VALUES ('1991-05-08', '가상내과', '기침', '주사', '1991-06-08') RETURNING id`,
  );
  const visitId = visit.rows[0]!.id;
  await from.query(
    `INSERT INTO medications (name, dose, start_on, end_on, visit_id)
     VALUES ('약', '500mg', '1991-04-20', '1991-05-02', $1)`,
    [visitId],
  );
  await from.query(
    `INSERT INTO lab_results (test_date, name, value, unit, ref_low, ref_high, visit_id)
     VALUES ('1991-05-09', '콜레스테롤', 190.55, 'mg/dL', 0, 200, $1)`,
    [visitId],
  );
  await from.query(
    `INSERT INTO meal_entries (entry_date, servings, name, calories, carbs, is_junk)
     VALUES ('1991-05-02', 1.5, '밥', 100.25, 10, true)`,
  );
  // The backup drops user_id and this table has no default for it, so the restore must write it (#528).
  await from.query(
    `INSERT INTO user_settings (user_id, time_zone, weight_unit, currency)
     VALUES ('local', 'Europe/London', 'lb', 'GBP')`,
  );
  const food = await from.query<{ id: number }>('SELECT id FROM foods ORDER BY id LIMIT 1');
  const combo = await from.query<{ id: number }>(
    `INSERT INTO meal_combos (name) VALUES ('세트') RETURNING id`,
  );
  await from.query(
    `INSERT INTO meal_combo_items (combo_id, position, food_id, servings) VALUES ($1, 1, $2, 1.25)`,
    [combo.rows[0]!.id, food.rows[0]!.id],
  );
});

after(async () => {
  if (skip) return;
  await from.end();
  await to.end();
  for (const schema of [source, target])
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await admin.end();
});

test('every table is in the backup, parents first, and none is forgotten', { skip }, async () => {
  const backup = await makeBackup(from);
  const layout = await readLayout(from);
  const { rows } = await from.query<{ name: string }>(
    `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name <> 'schema_migrations'`,
  );
  assert.deepEqual(Object.keys(backup.tables).sort(), rows.map((row) => row.name).sort());
  assert.ok(layout.tables.indexOf('meal_combos') < layout.tables.indexOf('meal_combo_items'));
  assert.ok(layout.tables.indexOf('clinic_visits') < layout.tables.indexOf('medications'));
  assert.equal(backup.app, 'health-log');
  assert.match(backup.schemaVersion, /^\d{3}_/);
});

test('every table is seeded or listed as empty on purpose', { skip }, async () => {
  const backup = await makeBackup(from);
  const empty = Object.entries(backup.tables)
    .filter(([, list]) => list.length === 0)
    .map(([name]) => name)
    .sort();
  assert.deepEqual(empty, [...emptyInSeed].sort());
});

test('a backup restored into an empty database reproduces every table', { skip }, async () => {
  const saved = await makeBackup(from);
  await withApi(to, async (call) => {
    const { status, data } = await call('/api/backup/restore', { method: 'POST', body: saved });
    assert.equal(status, 200);
    expectResponse(operations, 'POST /api/backup/restore', { status, data });
  });
  const restored = await makeBackup(to);
  const sorted = (tables: typeof saved.tables) =>
    Object.fromEntries(
      Object.entries(tables).map(([name, rows]) => [
        name,
        rows.map((row) => JSON.stringify(row)).sort(),
      ]),
    );
  assert.deepEqual(sorted(restored.tables), sorted(saved.tables));
  // makeBackup reads only the signed-in user's rows, so also check who owns the restored one.
  const settings = await to.query('SELECT user_id, time_zone FROM user_settings');
  assert.deepEqual(settings.rows, [{ user_id: 'local', time_zone: 'Europe/London' }]);
  // Two-decimal values come back exactly, and ids continue after the restored ones.
  const weight = await to.query(
    `SELECT weight_kg FROM body_records WHERE record_date = '1991-05-04'`,
  );
  assert.equal(Number(weight.rows[0].weight_kg), 70.55);
  const next = await to.query<{ id: string }>(
    `INSERT INTO meal_combos (name) VALUES ('다음') RETURNING id`,
  );
  const ids = saved.tables['meal_combos']!.map((row) => Number(row['id']));
  assert.ok(Number(next.rows[0]!.id) > Math.max(...ids));
});

test('a food that exists under another id is matched by name and brand', { skip }, async () => {
  const saved = await makeBackup(from);
  const seeded = saved.tables['foods']!;
  const first = seeded[0]!;
  const second = seeded[1]!;
  const top = Math.max(...seeded.map((row) => Number(row['id'])));
  const food = (id: number, name: string, brand: string | null, calories: number) => ({
    ...first,
    id,
    name,
    brand,
    calories,
  });
  // The target numbered its own foods: one id of the file holds another food there, and the file's foods are elsewhere.
  await to.query(
    `INSERT INTO foods (id, name, brand, serving_size, serving_unit, calories) OVERRIDING SYSTEM VALUE
     VALUES ($1, 'Only here', NULL, 1, 'serving', 1), ($2, 'Test stew', NULL, 1, 'serving', 2),
       ($3, 'Test stew', 'Brand', 1, 'serving', 3)`,
    [top + 1, top + 2, top + 3],
  );
  await to.query(
    `SELECT setval(pg_get_serial_sequence('foods', 'id'), (SELECT max(id) FROM foods))`,
  );
  const meal = saved.tables['meal_entries']![0]!;
  const item = saved.tables['meal_combo_items']![0]!;
  const file = {
    ...saved,
    tables: {
      ...saved.tables,
      foods: [
        ...seeded,
        food(top + 1, 'Test stew', null, 500),
        food(top + 2, 'Test stew', 'Brand', 600),
        food(top + 3, 'New dish', null, 700),
        food(top + 4, 'Newer dish', null, 800),
      ],
      meal_entries: [1, 2, 3, 4].map((n) => ({
        ...meal,
        id: Number(meal['id']) + n,
        food_id: top + n,
        name: `meal ${n}`,
      })),
      meal_combo_items: [{ ...item, food_id: top + 1 }],
    },
  };
  await withApi(to, async (call) => {
    const restore = (body: unknown) => call('/api/backup/restore', { method: 'POST', body });
    // A second restore of the same file finds every food by name and adds none.
    for (let round = 0; round < 2; round += 1) {
      const { status, data } = await restore(file);
      assert.equal(status, 200, String(data['error']));
      const meals = await to.query(
        `SELECT m.name AS meal, f.name, f.brand, f.calories FROM meal_entries m JOIN foods f ON f.id = m.food_id
         ORDER BY m.name`,
      );
      assert.deepEqual(
        meals.rows.map((row) => [row.meal, row.name, row.brand, Number(row.calories)]),
        [
          ['meal 1', 'Test stew', null, 500],
          ['meal 2', 'Test stew', 'Brand', 600],
          ['meal 3', 'New dish', null, 700],
          ['meal 4', 'Newer dish', null, 800],
        ],
      );
      const combo = await to.query(
        'SELECT f.name, f.brand FROM meal_combo_items i JOIN foods f ON f.id = i.food_id',
      );
      assert.deepEqual(combo.rows, [{ name: 'Test stew', brand: null }]);
      // Other users' meals may point at a food the file does not know: it keeps its id and its name.
      const kept = await to.query('SELECT name FROM foods WHERE id = $1', [top + 1]);
      assert.deepEqual(kept.rows, [{ name: 'Only here' }]);
      const count = await to.query('SELECT count(*)::int AS n FROM foods');
      assert.equal(count.rows[0].n, seeded.length + 5);
    }
    const withFoods = (foods: unknown[]) => ({ ...file, tables: { ...file.tables, foods } });
    for (const double of [
      { ...second, id: top + 9 },
      { ...second, name: 'Same id' },
    ]) {
      const { status, data } = await restore(withFoods([...file.tables.foods, double]));
      assert.equal(status, 400);
      assert.match(String(data['error']), /tables\.foods: two rows have the same key/);
    }
    // Without its food in the file, a meal must not land on whatever food holds that id here.
    const { status, data } = await restore(withFoods(seeded));
    assert.equal(status, 400);
    assert.match(String(data['error']), /food_id: a row refers to a row that is not in the backup/);
  });
});

test('GET /api/backup answers the whole backup file', { skip }, async () => {
  await withApi(from, async (call) => {
    const { status, data } = await call('/api/backup');
    assert.equal(status, 200);
    assert.equal(data['app'], 'health-log');
    assert.ok(Array.isArray((data['tables'] as Record<string, unknown>)['body_records']));
  });
});

test('a malformed file is refused with a field message and changes nothing', { skip }, async () => {
  const good = await makeBackup(from);
  const countOf = async () =>
    (await to.query('SELECT count(*)::int AS n FROM body_records')).rows[0].n as number;
  const countBefore = await countOf();
  const withTable = (name: string, rows: unknown[]) => ({
    ...good,
    tables: { ...good.tables, [name]: rows },
  });
  const bad = [
    { name: 'not a backup', body: { hello: 'world' }, message: /not a health-log backup/ },
    { name: 'unknown table', body: withTable('nope', []), message: /tables\.nope: unknown table/ },
    {
      name: 'unknown column',
      body: withTable('body_records', [{ ...good.tables['body_records']![0], bogus: 1 }]),
      message: /tables\.body_records\.0\.bogus: unknown column/,
    },
    {
      name: 'missing table',
      body: {
        ...good,
        tables: Object.fromEntries(Object.entries(good.tables).filter(([k]) => k !== 'foods')),
      },
      message: /tables\.foods: missing/,
    },
    {
      name: 'other schema version',
      body: { ...good, schemaVersion: '001_initial.sql' },
      message: /schemaVersion/,
    },
    {
      name: 'wrong value format',
      body: withTable('body_records', [{ record_date: 'not a date', weight_kg: 1 }]),
      message: /tables\.body_records: a value has an invalid format/,
    },
    {
      name: 'missing required value',
      body: withTable('body_records', [{ weight_kg: 1 }]),
      message: /tables\.body_records\.record_date: a value is required/,
    },
  ];
  await withApi(to, async (call) => {
    for (const { name, body, message } of bad) {
      const { status, data } = await call('/api/backup/restore', { method: 'POST', body });
      assert.equal(status, 400, name);
      assert.match(String(data['error']), message, name);
      expectResponse(operations, 'POST /api/backup/restore', { status, data });
    }
  });
  const countAfter = await countOf();
  assert.equal(countAfter, countBefore);
  assert.ok(countAfter > 0);
});

test('a restore file larger than the usual 256 kb request is accepted', { skip }, async () => {
  const good = await makeBackup(from);
  // About 700 kb of JSON: far over the 256 kb limit of other routes.
  const big = {
    ...good,
    tables: {
      ...good.tables,
      body_records: Array.from({ length: 3000 }, (_, index) => ({
        ...good.tables['body_records']![0],
        record_date: new Date(Date.UTC(1900, 0, 1 + index)).toISOString().slice(0, 10),
        memo: 'x'.repeat(100),
      })),
    },
  };
  await withApi(to, async (call) => {
    const { status } = await call('/api/backup/restore', { method: 'POST', body: big });
    assert.equal(status, 200);
  });
  const { rows } = await to.query('SELECT count(*)::int AS n FROM body_records');
  assert.equal(rows[0].n, 3000);
});
