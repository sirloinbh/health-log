import { shortMonthDay } from './daily-date';
import { plural } from './lib/format';

export type Period = 'week' | 'month' | 'weeks12';

type Count = { days: number; yes: number };
type DietCount = Count & { normal: number; overate: number };
export type ReportSummary = {
  from: string;
  to: string;
  calories: { days: number; incompleteDays: number; average: number | null };
  drinking: { days: number; drinkingDays: number };
  smoking: { days: number; smokingDays: number };
  diet: DietCount;
  sleepGood: Count & { normal: number; short: number };
};
type ReportDay = {
  date: string;
  calories: number | null;
  drank: boolean | null;
  dietLevel: 'kept' | 'normal' | 'overate' | null;
  sleepLevel: 'good' | 'normal' | 'short' | null;
  weightKg: number | null;
};
type Night = { nights: number; good: number; normal: number; short: number };
type ConditionScore = { days: number; average: number | null };
export type ConditionGroup = {
  days: number;
  mood: ConditionScore;
  energy: ConditionScore;
  stress: ConditionScore;
};
export type ConditionSplit = { with: ConditionGroup; without: ConditionGroup };
type ConditionAfter = Record<'shortSleep' | 'drinking' | 'muchSugar', ConditionSplit>;
export type Report = {
  period: Period;
  current: ReportSummary;
  previous: ReportSummary;
  days: ReportDay[];
  /** The calorie goal in force on the period's last day, or null. */
  calorieGoal: number | null;
  sleepAfterDrinking: { afterDrinking: Night; afterNoDrinking: Night };
  sleepAfterCaffeine: Record<'none' | 'low' | 'high', Night>;
  conditionAfter: ConditionAfter;
  symptoms: { count: number; notes: { date: string; note: string }[] };
};

/** A night's sleep check as a number for charts: slept little 1, normal 2, slept well 3. */
export const sleepScore = { short: 1, normal: 2, good: 3 } as const;

export type PeriodWords = { name: string; previous: string };

// How each period is named on screen.
export const periodWords: Record<Period, PeriodWords> = {
  week: { name: 'week', previous: 'last week' },
  month: { name: 'month', previous: 'last month' },
  weeks12: { name: '12 weeks', previous: 'the 12 weeks before' },
};

const signed = (value: number, text: string) =>
  value > 0 ? `+${text}` : value < 0 ? `-${text}` : text;

/**
 * How this period compares with the one before. Either side without a record has nothing to
 * compare, which is said instead of a change.
 */
export const changeText = (
  current: number | null,
  previous: number | null,
  previousDays: number,
  words: PeriodWords,
  format: (magnitude: number) => string,
) => {
  if (current === null) return null;
  if (previous === null) return `No records ${words.previous}`;
  // The earlier period's day count, so a change against one recorded day reads as thin as it is.
  const earlier = `${words.previous} (${plural(previousDays, 'day')})`;
  const change = current - previous;
  if (change === 0) return `Same as ${earlier}`;
  return `${signed(change, format(Math.abs(change)))} vs ${earlier}`;
};

export const shareOf = ({ days, yes }: Count) => (days ? Math.round((yes / days) * 100) : null);

export const daysText = (days: number) => `${plural(days, 'day')} recorded`;

/** Fewer nights than this in either group make the comparison too thin to lean on. */
export const fewNights = 5;

/** Fewest days with a score on each side before a condition comparison is shown (#324). */
export const fewConditionDays = 3;

/** A day with more caffeine than this (mg) is in the "more" group of the caffeine card (#326). */
export const highCaffeineMg = 200;

/** "3.5" for an average score; "–" when no day has that score. */
export const scoreAverageText = (average: number | null) =>
  average === null ? '–' : average.toFixed(1);

const yearOf = (date: string) => Number(date.slice(0, 4));

/**
 * "Nov 2 – Nov 8" for a period of this year. Another year, or one the period crosses, is
 * written out, as the daily page does ("Jan 1, 2000"): "Nov 1 – Nov 30, 2025",
 * "Dec 27, 1999 – Jan 2, 2000" (#129). Without the server's today the year is written too.
 */
export const spanLabel = ({ from, to }: { from: string; to: string }, today: string | null) => {
  if (yearOf(from) !== yearOf(to)) {
    return `${shortMonthDay(from)}, ${yearOf(from)} – ${shortMonthDay(to)}, ${yearOf(to)}`;
  }
  if (today === null || yearOf(today) !== yearOf(from)) {
    return `${shortMonthDay(from)} – ${shortMonthDay(to)}, ${yearOf(from)}`;
  }
  return `${shortMonthDay(from)} – ${shortMonthDay(to)}`;
};

/** The date to ask for one period before or after the one that holds `date`. */
export const shiftPeriod = (period: Period, from: string, step: -1 | 1) => {
  const start = Date.parse(`${from}T00:00:00Z`);
  if (period === 'week') return new Date(start + step * 7 * 86_400_000).toISOString().slice(0, 10);
  if (period === 'weeks12') {
    return new Date(start + step * 84 * 86_400_000).toISOString().slice(0, 10);
  }
  const day = new Date(start);
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + step, 1))
    .toISOString()
    .slice(0, 10);
};
