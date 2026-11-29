import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { Pool } from 'pg';

import { testDatabaseSkip, withApi } from './helpers.js';

const url = process.env.TEST_DATABASE_URL;
const skip = testDatabaseSkip(url);

const prefix = 'combo-test-';
// Far from any real record and from the days other test files use; each test keeps to its own day.
const days = ['1992-01-01', '1992-01-02', '1992-01-03', '1992-01-04'];
const trigger = 'combo_test_fail_on_record';

type Total = { value: number | null; missing: number };
type Combo = {
  id: number;
  name: string;
  items: Record<string, unknown>[];
  calories: Total;
};

let pool: Pool;

const dropTrigger = async () => {
  await pool.query(`DROP TRIGGER IF EXISTS ${trigger} ON meal_entries`);
  await pool.query(`DROP FUNCTION IF EXISTS ${trigger}()`);
};

const clean = async () => {
  await dropTrigger();
  await pool.query('DELETE FROM meal_entries WHERE entry_date = ANY($1)', [days]);
  await pool.query('DELETE FROM meal_combos WHERE name LIKE $1', [`${prefix}%`]);
  await pool.query('DELETE FROM foods WHERE name LIKE $1', [`${prefix}%`]);
};

before(async () => {
  if (skip) return;
  pool = new Pool({ connectionString: url });
  await clean();
});

after(async () => {
  if (skip) return;
  await clean();
  await pool.end();
});

const addFood = async (name: string, nutrients: Record<string, number> = {}) => {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO foods (name, brand, serving_size, serving_unit, calories, protein, sodium)
     VALUES ($1, 'test-brand', 100, 'g', $2, $3, $4) RETURNING id`,
    [
      name.startsWith(prefix) ? name : `${prefix}${name}`,
      nutrients.calories ?? null,
      nutrients.protein ?? null,
      nutrients.sodium ?? null,
    ],
  );
  return Number(rows[0]!.id);
};

const comboBody = (name: string, items: [number, number][]) => ({
  name: `${prefix}${name}`,
  items: items.map(([foodId, servings]) => ({ foodId, servings })),
});

test('a combo lists its foods in order with the calories they add up to', { skip }, async () => {
  const rice = await addFood('rice', { calories: 123.45, protein: 2 });
  const soup = await addFood('soup', { calories: 80 });
  const water = await addFood('water');
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/combos', {
      method: 'POST',
      body: comboBody('lunch-set', [
        [soup, 2],
        [rice, 1.5],
        [water, 1],
      ]),
    });
    const combo = data as unknown as Combo;
    assert.equal(status, 201);
    assert.equal(combo.name, `${prefix}lunch-set`);
    assert.deepEqual(
      combo.items.map((item) => [item.foodId, item.servings, item.calories]),
      [
        [soup, 2, 160],
        [rice, 1.5, 185.18],
        [water, 1, null],
      ],
    );
    assert.equal(combo.items[0]!.brand, 'test-brand');
    assert.equal(combo.items[0]!.servingUnit, 'g');
    assert.deepEqual(combo.calories, { value: 345.18, missing: 1 });

    const listed = ((await call('/api/combos')).data.combos as Combo[]).find(
      (item) => item.id === combo.id,
    );
    assert.deepEqual(listed, combo);
  });
});

test('two combos cannot share a name, whatever the case', { skip }, async () => {
  const food = await addFood('dup-food', { calories: 10 });
  await withApi(pool, async (call) => {
    const first = await call('/api/combos', {
      method: 'POST',
      body: comboBody('Same', [[food, 1]]),
    });
    assert.equal(first.status, 201);
    const second = await call('/api/combos', {
      method: 'POST',
      body: comboBody('same', [[food, 1]]),
    });
    assert.equal(second.status, 409);
    assert.equal(second.data.error, 'A combo with that name already exists');
  });
});

test('a food that does not exist saves no part of the combo', { skip }, async () => {
  const food = await addFood('real', { calories: 10 });
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/combos', {
      method: 'POST',
      body: comboBody('with-missing', [
        [food, 1],
        [999_999_999, 1],
      ]),
    });
    assert.equal(status, 400);
    assert.equal(data.error, 'Some foods could not be found');
    const { rowCount } = await pool.query('SELECT 1 FROM meal_combos WHERE name = $1', [
      `${prefix}with-missing`,
    ]);
    assert.equal(rowCount, 0);
  });
});

test('editing or deleting a combo that is not there is a 404', { skip }, async () => {
  const food = await addFood('nowhere', { calories: 1 });
  await withApi(pool, async (call) => {
    const edited = await call('/api/combos/999999999', {
      method: 'PUT',
      body: comboBody('nowhere', [[food, 1]]),
    });
    assert.equal(edited.status, 404);
    assert.equal(edited.data.error, 'Combo not found');
    const deleted = await call('/api/combos/999999999', { method: 'DELETE' });
    assert.equal(deleted.status, 404);
    assert.equal(deleted.data.error, 'Combo not found');
  });
});

test('a failed edit keeps the combo as it was', { skip }, async () => {
  const food = await addFood('kept', { calories: 10 });
  await withApi(pool, async (call) => {
    const combo = (
      await call('/api/combos', { method: 'POST', body: comboBody('kept', [[food, 2]]) })
    ).data as unknown as Combo;
    const edited = await call(`/api/combos/${combo.id}`, {
      method: 'PUT',
      body: comboBody('kept-renamed', [[999_999_999, 1]]),
    });
    assert.equal(edited.status, 400);
    const listed = ((await call('/api/combos')).data.combos as Combo[]).find(
      (item) => item.id === combo.id,
    );
    assert.deepEqual(listed, combo);
  });
});
