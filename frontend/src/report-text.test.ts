import { expect, test } from 'vitest';

import { periodsOf } from '../../shared/contract';
import { changeText, periodWords, shareOf, shiftPeriod, spanLabel } from './report-text';

// Any formatter works; this one reads minutes as hours and minutes.
const minutesText = (minutes: number) => {
  const whole = Math.round(minutes);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours === 0) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
};

test('a change says which way and how many days the earlier side had; an empty side is no change', () => {
  const words = periodWords.week;
  expect(changeText(450, 420, 5, words, minutesText)).toBe('+30 min vs last week (5 days)');
  expect(changeText(400, 460, 1, words, minutesText)).toBe('-1 h vs last week (1 day)');
  expect(changeText(420, 420, 3, words, minutesText)).toBe('Same as last week (3 days)');
  expect(changeText(420, 420, 20, periodWords.month, minutesText)).toBe(
    'Same as last month (20 days)',
  );
  expect(changeText(420, null, 0, words, minutesText)).toBe('No records last week');
  expect(changeText(null, 420, 4, words, minutesText)).toBeNull();
});

test('a share is out of the days answered, and none answered is no share', () => {
  expect(shareOf({ days: 4, yes: 3 })).toBe(75);
  expect(shareOf({ days: 3, yes: 2 })).toBe(67);
  expect(shareOf({ days: 0, yes: 0 })).toBeNull();
});

test('moving a period steps a week or a calendar month, across a year too', () => {
  expect(shiftPeriod('week', '2026-11-02', -1)).toBe('2026-10-26');
  expect(shiftPeriod('week', '2026-12-28', 1)).toBe('2027-01-04');
  expect(shiftPeriod('month', '2026-01-01', -1)).toBe('2025-12-01');
  expect(shiftPeriod('month', '2026-12-01', 1)).toBe('2027-01-01');
});

test('a span of this year reads as Korean month and day', () => {
  expect(spanLabel({ from: '2026-11-02', to: '2026-11-08' }, '2026-11-05')).toBe('Nov 2 – Nov 8');
});

test('a span of another year, or across one, names the year (#129)', () => {
  expect(spanLabel({ from: '1999-12-27', to: '2000-01-02' }, '2026-11-05')).toBe(
    'Dec 27, 1999 – Jan 2, 2000',
  );
  expect(spanLabel({ from: '2025-11-01', to: '2025-11-30' }, '2026-11-05')).toBe(
    'Nov 1 – Nov 30, 2025',
  );
  // A week across this new year names both years too.
  expect(spanLabel({ from: '2026-12-28', to: '2027-01-03' }, '2026-12-30')).toBe(
    'Dec 28, 2026 – Jan 3, 2027',
  );
  // Without the server's today, which year is this one is unknown.
  expect(spanLabel({ from: '2026-11-02', to: '2026-11-08' }, null)).toBe('Nov 2 – Nov 8, 2026');
});

test('12 weeks step by 84 days (#350)', () => {
  expect(shiftPeriod('weeks12', '2026-08-17', 1)).toBe('2026-11-09');
  expect(shiftPeriod('weeks12', '2026-08-17', -1)).toBe('2026-05-25');
  expect(periodsOf('2026-11-05').weeks12).toEqual({ from: '2026-08-17', to: '2026-11-08' });
});

// The screen and the server read periods from the same shared contract (#215).
test('the period holding a date is Monday to Sunday, or the calendar month', () => {
  expect(periodsOf('2026-11-05').week).toEqual({ from: '2026-11-02', to: '2026-11-08' });
  expect(periodsOf('2026-11-08').week).toEqual({ from: '2026-11-02', to: '2026-11-08' });
  expect(periodsOf('2000-01-01').week).toEqual({ from: '1999-12-27', to: '2000-01-02' });
  expect(periodsOf('2024-02-10').month).toEqual({ from: '2024-02-01', to: '2024-02-29' });
  expect(periodsOf('2099-12-31').month).toEqual({ from: '2099-12-01', to: '2099-12-31' });
});
