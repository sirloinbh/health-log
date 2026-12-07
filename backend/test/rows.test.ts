import assert from 'node:assert/strict';
import { test } from 'node:test';

import { oneRow } from '../src/rows.js';

test('oneRow gives the only row', () => {
  assert.deepEqual(oneRow([{ id: 7 }]), { id: 7 });
});

test('oneRow throws when the query returned no row', () => {
  assert.throws(() => oneRow([]), /The query returned no row/);
});
