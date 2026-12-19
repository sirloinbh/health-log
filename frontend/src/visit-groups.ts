import type { Visit } from './visit-text';

const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "2026-03" as "March 2026". */
export function monthLabel(month: string) {
  const [year, number] = month.split('-');
  return `${monthNames[Number(number) - 1] ?? month} ${year ?? ''}`.trim();
}

export type VisitMonth = { month: string; label: string; visits: Visit[] };

/** The visits in the order given, grouped by the month of their date (#438). */
export function groupByMonth(visits: readonly Visit[]): VisitMonth[] {
  const groups: VisitMonth[] = [];
  for (const visit of visits) {
    const month = visit.date.slice(0, 7);
    const last = groups.at(-1);
    if (last?.month === month) last.visits.push(visit);
    else groups.push({ month, label: monthLabel(month), visits: [visit] });
  }
  return groups;
}
