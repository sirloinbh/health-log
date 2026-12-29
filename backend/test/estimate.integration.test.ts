import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { Pool } from 'pg';

import type { Estimate, Estimator } from '../src/claude-call.js';
import { testDatabaseSkip, withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const skip = testDatabaseSkip(url);

const prefix = 'estimate-test-';
// Far from any real record; each test keeps to its own day.
const days = [
  '1993-01-01',
  '1993-01-02',
  '1993-01-03',
  '1993-01-04',
  '1993-01-05',
  '1993-01-06',
  '1993-01-07',
  '1993-01-08',
];

type Entry = Record<string, unknown> & { id: number; name: string; estimate: string | null };
type Day = {
  entries: Entry[];
  totals: Record<string, { value: number | null; missing: number }>;
};

let pool: Pool;

const clean = async () => {
  await pool.query('DELETE FROM meal_entries WHERE entry_date = ANY($1)', [days]);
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

const ramen: Estimate = { calories: 500, carbs: 80, protein: 12, fat: 14, sugars: 4, sodium: 1800 };

/** An estimator that counts its calls and answers `answer` (or fails when it is null). */
const stub = (answer: Estimate | null) => {
  const calls: string[] = [];
  const estimator: Estimator = async (name) => {
    calls.push(name);
    if (!answer) throw new Error('The call failed');
    return answer;
  };
  return { calls, estimator };
};

/** Reads the day until no item is waiting for its estimate (the estimate runs after the add). */
const settled = async (call: Parameters<Parameters<typeof withApi>[1]>[0], date: string) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const day = (await call(`/api/meals/${date}`)).data as unknown as Day;
    if (!day.entries.some((entry) => entry.estimate === 'pending')) return day;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('The estimate never finished');
};

const add = (call: Parameters<Parameters<typeof withApi>[1]>[0], date: string, name: string) =>
  call(`/api/meals/${date}`, { method: 'POST', body: { servings: 1, name } });

test(
  'an item with no match waits, then shows the estimate and the day totals change',
  { skip },
  async () => {
    const { calls, estimator } = stub(ramen);
    await withApi(
      pool,
      async (call) => {
        const added = await add(call, days[0]!, `${prefix}ramen`);
        assert.equal(added.status, 201);
        // The answer to the add does not wait for the estimate.
        const first = (added.data as unknown as Day).entries[0]!;
        assert.equal(first['calories'], null);
        const day = await settled(call, days[0]!);
        const item = day.entries[0]!;
        assert.equal(item.estimate, 'estimated');
        assert.equal(item['calories'], 500);
        assert.equal(item['sodium'], 1800);
        assert.deepEqual(day.totals['calories'], { value: 500, missing: 0 });
        assert.deepEqual(calls, [`${prefix}ramen`]);
      },
      { estimator },
    );
  },
);

test(
  'the estimate is saved to foods, so the same name on another day makes no call',
  { skip },
  async () => {
    const { calls, estimator } = stub(ramen);
    await withApi(
      pool,
      async (call) => {
        await add(call, days[1]!, `${prefix}noodles`);
        await settled(call, days[1]!);
        const { rows } = await pool.query(
          'SELECT source_type, calories FROM foods WHERE name = $1',
          [`${prefix}noodles`],
        );
        assert.deepEqual(rows, [{ source_type: 'estimate', calories: 500 }]);

        // A different day, other spelling: matched from foods, with the numbers in the answer itself.
        const again = await add(call, days[2]!, `${prefix.toUpperCase()}Noodles`);
        const item = (again.data as unknown as Day).entries[0]!;
        assert.equal(item.estimate, 'estimated');
        assert.equal(item['calories'], 500);
        assert.notEqual(item['foodId'], null);
        assert.equal(calls.length, 1, 'no second call');
      },
      { estimator },
    );
  },
);

test(
  'the food an estimate saves takes the junk food mark of its item (#535)',
  { skip },
  async () => {
    const { estimator } = stub(ramen);
    await withApi(
      pool,
      async (call) => {
        const path = `/api/meals/${days[6]}`;
        const name = `${prefix}fries`;
        await call(path, { method: 'POST', body: { servings: 1, name, isJunk: true } });
        const foodId = (await settled(call, days[6]!)).entries[0]!['foodId'];
        const again = await call(path, { method: 'POST', body: { servings: 1, foodId } });
        assert.equal(again.status, 201);
        assert.deepEqual(
          (again.data as unknown as Day).entries.map((entry) => entry['isJunk']),
          [true, true],
        );
      },
      { estimator },
    );
  },
);

test('a stored food matches by name and its serving numbers are used', { skip }, async () => {
  const { calls, estimator } = stub(ramen);
  await pool.query(
    `INSERT INTO foods (name, serving_size, serving_unit, calories, carbs, protein, source_type)
     VALUES ($1, 100, 'g', 250, 30, 9, 'manual')`,
    [`${prefix}stew`],
  );
  await withApi(
    pool,
    async (call) => {
      const added = await call(`/api/meals/${days[3]}`, {
        method: 'POST',
        body: { servings: 2, name: `  ${prefix}Stew ` },
      });
      const item = (added.data as unknown as Day).entries[0]!;
      assert.equal(item['calories'], 500, 'per serving 250 times 2 servings');
      assert.equal(item['protein'], 18);
      assert.equal(item.estimate, 'estimated');
      assert.equal(calls.length, 0);
    },
    { estimator },
  );
});

test('with the call failing the item still saves and shows no estimate', { skip }, async () => {
  const { estimator } = stub(null);
  await withApi(
    pool,
    async (call) => {
      const added = await add(call, days[4]!, `${prefix}mystery`);
      assert.equal(added.status, 201);
      const day = await settled(call, days[4]!);
      assert.equal(day.entries[0]!.estimate, 'failed');
      assert.equal(day.entries[0]!['calories'], null);
      assert.deepEqual(day.totals['calories'], { value: null, missing: 1 });
    },
    { estimator },
  );
});

test('without an estimator the item saves with no estimate', { skip }, async () => {
  await withApi(pool, async (call) => {
    const added = await add(call, days[4]!, `${prefix}no-key`);
    assert.equal(added.status, 201);
    assert.equal((added.data as unknown as Day).entries.at(-1)!.estimate, 'failed');
  });
});

test(
  'numbers typed by hand are kept, and a late estimate does not overwrite them',
  { skip },
  async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const estimator: Estimator = async () => {
      await gate;
      return ramen;
    };
    await withApi(
      pool,
      async (call) => {
        const added = await add(call, days[5]!, `${prefix}slow`);
        const id = (added.data as unknown as Day).entries[0]!.id;
        const edited = await call(`/api/meals/${days[5]}/entries/${id}`, {
          method: 'PATCH',
          body: { calories: 300, protein: 10 },
        });
        assert.equal(edited.status, 200);
        const item = (edited.data as unknown as Day).entries[0]!;
        assert.equal(item.estimate, 'manual');
        assert.equal(item['calories'], 300);
        release();
        await new Promise((resolve) => setTimeout(resolve, 200));
        const day = (await call(`/api/meals/${days[5]}`)).data as unknown as Day;
        assert.equal(day.entries[0]!['calories'], 300);
        assert.equal(day.entries[0]!.estimate, 'manual');
        assert.equal(day.entries[0]!['protein'], 10);
      },
      { estimator },
    );
  },
);

test(
  'an estimate stays marked when its food is added by id or another nutrient is corrected (#536)',
  { skip },
  async () => {
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO foods (name, serving_size, serving_unit, calories, sodium, source_type)
     VALUES ($1, 1, 'serving', 700, 1500, 'estimate'), ($2, 1, 'serving', 200, 10, 'manual') RETURNING id`,
      [`${prefix}guess`, `${prefix}known`],
    );
    await withApi(pool, async (call) => {
      const path = `/api/meals/${days[7]}`;
      const entries = (answer: { data: unknown }) => (answer.data as Day).entries;
      for (const { id: foodId } of rows)
        await call(path, { method: 'POST', body: { servings: 1, foodId } });
      const [guess, known] = entries(await call(path)) as [Entry, Entry];
      assert.equal(guess.estimate, 'estimated');
      assert.equal(known.estimate, null);

      const patch = async (id: number, body: object) =>
        entries(await call(`${path}/entries/${id}`, { method: 'PATCH', body })).find(
          (entry) => entry.id === id,
        )!;
      const salted = await patch(guess.id, { sodium: 900 });
      assert.equal(salted['sodium'], 900);
      assert.equal(salted['calories'], 700);
      assert.equal(salted.estimate, 'estimated');
      assert.equal((await patch(known.id, { sodium: 20 })).estimate, 'manual');
      assert.equal((await patch(guess.id, { calories: 650 })).estimate, 'manual');
      // Once the calories are typed, a later correction does not bring the mark back.
      assert.equal((await patch(guess.id, { sodium: 800 })).estimate, 'manual');
    });
  },
);

test(
  'one nutrient typed while the estimate is on its way keeps the estimate out',
  { skip },
  async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await withApi(
      pool,
      async (call) => {
        const added = await add(call, days[7]!, `${prefix}waiting`);
        const { id } = (added.data as unknown as Day).entries.at(-1)!;
        await call(`/api/meals/${days[7]}/entries/${id}`, {
          method: 'PATCH',
          body: { sodium: 100 },
        });
        release();
        await new Promise((resolve) => setTimeout(resolve, 200));
        const day = (await call(`/api/meals/${days[7]}`)).data as unknown as Day;
        const item = day.entries.find((entry) => entry.id === id)!;
        assert.deepEqual([item.estimate, item['sodium'], item['calories']], ['manual', 100, null]);
      },
      { estimator: () => gate.then(() => ramen) },
    );
  },
);

test(
  'the amount and the junk mark can be changed, and leave the numbers and the estimate alone (#545)',
  { skip },
  async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await withApi(
      pool,
      async (call) => {
        const added = await add(call, days[7]!, `${prefix}second bowl`);
        const { id } = (added.data as unknown as Day).entries.at(-1)!;
        const path = `/api/meals/${days[7]}/entries/${id}`;
        const read = (answer: Awaited<ReturnType<typeof call>>) => {
          assert.equal(answer.status, 200);
          const item = (answer.data as unknown as Day).entries.find((entry) => entry.id === id)!;
          return [item.estimate, item['servings'], item['isJunk'], item['calories']];
        };
        // Changed while the estimate is on its way: the item keeps waiting for it.
        assert.deepEqual(read(await call(path, { method: 'PATCH', body: { servings: 3 } })), [
          'pending',
          3,
          false,
          null,
        ]);
        release();
        await new Promise((resolve) => setTimeout(resolve, 200));
        const one = ramen.calories!;
        assert.deepEqual(read(await call(path, { method: 'PATCH', body: { isJunk: true } })), [
          'estimated',
          3,
          true,
          one * 3,
        ]);
        const both = { servings: 0.5, isJunk: false };
        assert.deepEqual(read(await call(path, { method: 'PATCH', body: both })), [
          'estimated',
          0.5,
          false,
          one / 2,
        ]);
        // An amount together with typed calories, which are per serving.
        const typed = { servings: 2, calories: 300 };
        assert.deepEqual(read(await call(path, { method: 'PATCH', body: typed })), [
          'manual',
          2,
          false,
          600,
        ]);
        for (const body of [
          { servings: 0 },
          { servings: 1.234 },
          { servings: 1000 },
          { isJunk: 1 },
        ]) {
          assert.equal((await call(path, { method: 'PATCH', body })).status, 400);
        }
      },
      { estimator: () => gate.then(() => ramen) },
    );
  },
);

test('a hand edit needs a number, on an item of that day', { skip }, async () => {
  await withApi(pool, async (call) => {
    const path = `/api/meals/${days[0]}/entries`;
    const empty = await call(`${path}/1`, { method: 'PATCH', body: {} });
    assert.equal(empty.status, 400);
    assert.equal(empty.data['error'], 'Enter at least one value');
    const negative = await call(`${path}/1`, { method: 'PATCH', body: { calories: -1 } });
    assert.equal(negative.status, 400);
    const missing = await call(`${path}/2000000000`, { method: 'PATCH', body: { calories: 1 } });
    assert.equal(missing.status, 404);
  });
});

test('an item with typed calories is manual and never estimated', { skip }, async () => {
  const { calls, estimator } = stub(ramen);
  await withApi(
    pool,
    async (call) => {
      const added = await call(`/api/meals/${days[0]}`, {
        method: 'POST',
        body: { servings: 1, name: `${prefix}typed`, calories: 120 },
      });
      const item = (added.data as unknown as Day).entries.find(
        ({ name }) => name === `${prefix}typed`,
      )!;
      assert.equal(item.estimate, 'manual');
      assert.equal(calls.length, 0);
    },
    { estimator },
  );
});
