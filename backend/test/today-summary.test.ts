import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatTodaySummary } from '../src/today-summary.js';

test('today_summary: nothing recorded', () => {
  const s = formatTodaySummary('2026-12-03', {
    meals: 0,
    calories: null,
    caloriesMissing: 0,
    sleepLevel: null,
  });
  assert.deepEqual(s, {
    date: '2026-12-03',
    headline: 'Nothing recorded today',
    items: [],
    empty: true,
    path: '/',
  });
});

test('today_summary: meals and sleep', () => {
  const s = formatTodaySummary('2026-12-03', {
    meals: 3,
    calories: 1850.4,
    caloriesMissing: 0,
    sleepLevel: 'good',
  });
  assert.equal(s.headline, '3 meal items');
  assert.deepEqual(s.items, [
    { label: 'Calories', value: '1,850 kcal' },
    { label: 'Sleep', value: 'Slept well' },
  ]);
  assert.equal(s.empty, false);
});

test('today_summary: unknown calories are not 0, and a partial total says so (#537)', () => {
  const caloriesOf = (calories: number | null, caloriesMissing: number) =>
    formatTodaySummary('2026-12-03', { meals: 2, calories, caloriesMissing, sleepLevel: null })
      .items;
  assert.deepEqual(caloriesOf(null, 2), [{ label: 'Calories', value: 'Unknown' }]);
  assert.deepEqual(caloriesOf(400, 1), [{ label: 'Calories', value: '400 kcal or more' }]);
  // Water is known to have none.
  assert.deepEqual(caloriesOf(0, 0), [{ label: 'Calories', value: '0 kcal' }]);
});
