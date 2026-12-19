import { expect, test } from 'vitest';

import { groupByMonth, monthLabel } from './visit-groups';
import type { Visit } from './visit-text';

const visit = (id: number, date: string): Visit => ({
  id,
  date,
  clinic: `가상의원 ${id}`,
  reason: null,
  treatment: null,
  nextVisitOn: null,
});

test('a month reads as its name and year', () => {
  expect(monthLabel('2026-03')).toBe('March 2026');
  expect(monthLabel('2025-12')).toBe('December 2025');
});

test('visits are grouped by month and keep their order', () => {
  const groups = groupByMonth([
    visit(4, '2026-04-02'),
    visit(3, '2026-03-20'),
    visit(2, '2026-03-02'),
    visit(1, '2025-12-30'),
  ]);
  expect(groups.map((group) => [group.label, group.visits.map((item) => item.id)])).toEqual([
    ['April 2026', [4]],
    ['March 2026', [3, 2]],
    ['December 2025', [1]],
  ]);
});

test('no visits make no groups', () => {
  expect(groupByMonth([])).toEqual([]);
});
