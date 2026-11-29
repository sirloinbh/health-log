import { expect, test } from 'vitest';

import { spanText } from './habit-text';

test('a period reads as its first and last day', () => {
  expect(spanText({ from: '2026-11-02', to: '2026-11-08' })).toBe('Nov 2 – Nov 8');
});
