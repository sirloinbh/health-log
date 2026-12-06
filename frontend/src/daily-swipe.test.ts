import { expect, test } from 'vitest';

import { swipeStep } from './daily-swipe';

test('a long sideways swipe moves a day: right to the day before, left to the day after', () => {
  expect(swipeStep(120, 10)).toBe(-1);
  expect(swipeStep(-120, -10)).toBe(1);
});

test('a short move or a mostly vertical scroll is not a swipe', () => {
  expect(swipeStep(30, 0)).toBeNull();
  expect(swipeStep(100, 90)).toBeNull();
  expect(swipeStep(0, 200)).toBeNull();
});
