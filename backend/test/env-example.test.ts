import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseEnv } from 'node:util';

import { sharedAuth } from '../src/standard/auth.js';

// #532: the local run steps start from .env.example, so it has to be enough to start the API.
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const example = read('.env.example');

test('.env.example starts the API locally once AUTH_DISABLED is uncommented, and not before', () => {
  assert.throws(() => sharedAuth(parseEnv(example), () => {}), /AUTH_INTERNAL_URL is required/);
  const local = parseEnv(example.replace(/^# (?=AUTH_DISABLED=1$)/m, ''));
  assert.equal(local['AUTH_DISABLED'], '1');
  assert.equal(
    sharedAuth(local, () => {}),
    undefined,
  );
});

test('every setting compose reads is explained in .env.example or the README', () => {
  // The deploy script sets IMAGE_TAG itself.
  const documented = `${example}\n${read('README.md')}\nIMAGE_TAG`;
  const compose = read('compose.yaml');
  const names = [
    ...compose.matchAll(/(?<!\$)\$\{([A-Z_]+)/g),
    ...compose.matchAll(/^ +environment: ([A-Z_]+)$/gm),
  ].map((match) => match[1]!);
  assert.ok(names.includes('OWNER_USER_ID') && names.includes('NODE_AUTH_TOKEN'));
  assert.deepEqual(
    names.filter((name) => !new RegExp(`\\b${name}\\b`).test(documented)),
    [],
  );
});
