import { expect, test } from 'vitest';

import { addDays } from './components/period-nav/periods';
import { apiKey } from './lib/query';
import { refreshAfter } from './lib/query-writes';
import { testQueryClient } from './test/query';

// 2026-11-04 is a Wednesday; its week runs from 2026-11-02 to 2026-11-08.
const date = '2026-11-04';
const check = (day: string) => apiKey(`/api/checks/${day}`);
const report = apiKey('/api/report', 'week', date);
const summary = apiKey('/api/day-summary', date);
const goals = (day: string) => apiKey('/api/goals/days', day);

/** Which of `keys` a write to `path` marks as old. */
const markedBy = (path: string, keys: (readonly unknown[])[]) => {
  const client = testQueryClient();
  for (const key of keys) client.setQueryData(key, {});
  refreshAfter(client, path);
  return keys.filter((key) => client.getQueryState(key)?.isInvalidated);
};

test('each kind of record marks what is worked out from it as old (#541)', () => {
  const keys = [report, summary, goals(date)];
  expect(markedBy(`/api/meals/${date}`, keys)).toEqual(keys);
  expect(markedBy(`/api/meals/${date}/entries/3`, keys)).toEqual(keys);
  expect(markedBy(`/api/checks/${date}`, keys)).toEqual(keys);
  expect(markedBy(`/api/body/${date}`, keys)).toEqual([report, summary]);
  expect(markedBy(`/api/intake/${date}/tea`, keys)).toEqual([report]);
  expect(markedBy(`/api/symptoms/${date}`, keys)).toEqual([report]);
  expect(markedBy('/api/goals/calories', keys)).toEqual([report, goals(date)]);
  expect(markedBy('/api/visits', keys)).toEqual([]);
});

test('a check marks the other cached days of its week and month as old, not its own day (#541)', () => {
  const inMonth = check('2026-11-30');
  const inWeek = check('2026-10-31');
  const other = check('2026-10-25');
  // 2026-11-01 is a Sunday: its week starts in October.
  expect(markedBy('/api/checks/2026-11-01', [check('2026-11-01'), inMonth, inWeek, other])).toEqual(
    [inMonth, inWeek],
  );
  expect(markedBy(`/api/meals/${date}`, [check(addDays(date, 1))])).toEqual([]);
});
