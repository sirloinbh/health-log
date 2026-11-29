import { expect, test } from 'vitest';

import { waterText } from './quick-entry-text';

test('the water line counts cups and millilitres', () => {
  expect(waterText(0, 0)).toBe('0 cups · 0 ml');
  expect(waterText(1, 250)).toBe('1 cup · 250 ml');
  expect(waterText(5, 1250)).toBe('5 cups · 1,250 ml');
});
