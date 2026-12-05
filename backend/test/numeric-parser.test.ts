import '../src/app.js';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import pg from 'pg';

test('NUMERIC columns are read as numbers and two-decimal values round-trip (#424)', () => {
  const parse = pg.types.getTypeParser(1700) as (text: string) => unknown;
  assert.equal(parse('12.34'), 12.34);
  assert.equal(parse('0.10'), 0.1);
  assert.equal(parse('2000'), 2000);
  assert.equal(String(parse('72.50')), '72.5');
});
