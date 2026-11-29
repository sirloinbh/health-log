import { expect, test } from 'vitest';

import { amountText, intakeSummary } from './intake-text';

test('every amount is in mg of caffeine', () => {
  expect(amountText(1250)).toBe('1,250 mg');
  expect(amountText(40)).toBe('40 mg');
});

test('the summary gives the caffeine total', () => {
  const day = {
    date: '2026-11-04',
    kinds: {} as never,
    caffeineMg: 190,
  };
  expect(intakeSummary(day)).toBe('Caffeine 190 mg');
});
