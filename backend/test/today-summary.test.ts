import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatTodaySummary } from '../src/today-summary.js';

test('today_summary: nothing recorded', () => {
  const s = formatTodaySummary('2026-12-03', { meals: 0, calories: 0, sleepLevel: null });
  assert.deepEqual(s, {
    date: '2026-12-03',
    headline: 'Nothing recorded today',
    items: [],
    empty: true,
    path: '/',
  });
});

test('today_summary: meals and sleep', () => {
  const s = formatTodaySummary('2026-12-03', { meals: 3, calories: 1850.4, sleepLevel: 'good' });
  assert.equal(s.headline, '3 meal items');
  assert.deepEqual(s.items, [
    { label: 'Calories', value: '1,850 kcal' },
    { label: 'Sleep', value: 'Slept well' },
  ]);
  assert.equal(s.empty, false);
});
