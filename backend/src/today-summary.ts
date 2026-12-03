import type { Db } from './db.js';

// The `today_summary` tool (project-standards#1312, docs/ai-tools.md): one day's figures for the home screen.
// It returns counts and totals only, never a food name or a note a person wrote.
export type TodayFigures = { meals: number; calories: number; sleepMinutes: number | null };

const number = (value: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
const hours = (minutes: number) =>
  `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;

export function formatTodaySummary(date: string, f: TodayFigures) {
  const empty = f.meals === 0 && f.sleepMinutes === null;
  const items: { label: string; value: string }[] = [];
  if (f.meals) items.push({ label: 'Calories', value: `${number(f.calories)} kcal` });
  if (f.sleepMinutes !== null) items.push({ label: 'Sleep', value: hours(f.sleepMinutes) });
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
      `SELECT COUNT(*)::int AS meals, COALESCE(SUM(calories), 0)::float8 AS calories
       FROM meal_entries WHERE entry_date = $1`,
      [date],
    )
  ).rows[0];
  const sleep = (
    await db.query('SELECT duration_minutes FROM sleep_records WHERE sleep_date = $1', [date])
  ).rows[0];
  return formatTodaySummary(date, {
    meals: meals.meals,
    calories: meals.calories,
    sleepMinutes: sleep ? Number(sleep.duration_minutes) : null,
  });
}
