import type { Db } from './db.js';

// The `today_summary` tool (project-standards#1312, docs/ai-tools.md): one day's figures for the home screen.
// It returns counts and totals only, never a food name or a note a person wrote.
type SleepLevel = 'good' | 'normal' | 'short';
export type TodayFigures = { meals: number; calories: number; sleepLevel: SleepLevel | null };

// The same words as the Daily check (frontend/src/check-text.ts).
const sleepText: Record<SleepLevel, string> = {
  good: 'Slept well',
  normal: 'Normal',
  short: 'Slept little',
};

const number = (value: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);

export function formatTodaySummary(date: string, f: TodayFigures) {
  const empty = f.meals === 0 && f.sleepLevel === null;
  const items: { label: string; value: string }[] = [];
  if (f.meals) items.push({ label: 'Calories', value: `${number(f.calories)} kcal` });
  if (f.sleepLevel !== null) items.push({ label: 'Sleep', value: sleepText[f.sleepLevel] });
  return {
    date,
    headline: empty ? 'Nothing recorded today' : `${f.meals} meal item${f.meals === 1 ? '' : 's'}`,
    items,
    empty,
    path: '/',
  };
}

export async function todaySummary(db: Db, date: string) {
  const meals = (
    await db.query(
      `SELECT COUNT(*)::int AS meals, COALESCE(SUM(round(calories * servings, 2)), 0)::float8 AS calories
       FROM meal_entries WHERE entry_date = $1`,
      [date],
    )
  ).rows[0];
  const sleep = (
    await db.query('SELECT sleep_level FROM day_checks WHERE record_date = $1', [date])
  ).rows[0];
  return formatTodaySummary(date, {
    meals: meals.meals,
    calories: meals.calories,
    sleepLevel: sleep?.sleep_level ?? null,
  });
}
