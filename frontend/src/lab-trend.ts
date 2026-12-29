// One lab test over the years (#331): the points as the API sends them, and the figures built from them.
import { formatChange } from './body-change';

export type TrendPoint = {
  id: number;
  date: string;
  value: number;
  unit: string | null;
  refLow: number | null;
  refHigh: number | null;
};

export type TestName = { name: string; count: number; latest: string };

export type Trend = { name: string; points: TrendPoint[] };

export type TrendRow = TrendPoint & {
  /** Against the result before it, when that one used the same unit. */
  change: string | null;
  status: 'low' | 'normal' | 'high' | null;
};

/** Whole ten-thousandths, so 0.3 - 0.1 does not show as 0.19999999999999998. */
const scaled = (value: number) => Math.round(value * 10_000);

const statusOf = (point: TrendPoint) => {
  if (point.refLow === null && point.refHigh === null) return null;
  if (point.refLow !== null && point.value < point.refLow) return 'low' as const;
  if (point.refHigh !== null && point.value > point.refHigh) return 'high' as const;
  return 'normal' as const;
};

/** "+10 mg/dL", "−5.5", "No change"; null for the first result or when the unit changed. */
export function changeText(previous: TrendPoint | undefined, point: TrendPoint) {
  if (!previous || previous.unit !== point.unit) return null;
  const amount = (scaled(point.value) - scaled(previous.value)) / 10_000;
  return formatChange(
    { amount, from: previous.date, to: point.date },
    point.unit ? ` ${point.unit}` : '',
  );
}

/** The rows of the table: oldest first, as the API sends them. */
export const trendRows = (points: TrendPoint[]): TrendRow[] =>
  points.map((point, index) => ({
    ...point,
    change: changeText(points[index - 1], point),
    status: statusOf(point),
  }));

/** The units the test was recorded with, in the order first used. */
export const unitsOf = (points: TrendPoint[]) => [
  ...new Set(points.map((point) => point.unit).filter((unit): unit is string => unit !== null)),
];

/** True when the results do not all share one unit, so their values are not directly comparable. */
export const mixedUnits = (points: TrendPoint[]) =>
  new Set(points.map((point) => point.unit)).size > 1;

/** The count the selector shows next to a name: "LDL (3 results)". */
export const optionText = (item: TestName) =>
  `${item.name} (${item.count} ${item.count === 1 ? 'result' : 'results'})`;

/** The kit LineChart's input for one test (#466): a point per result, out-of-range results marked, the latest range as a band. */
export function chartOf(points: TrendPoint[]) {
  const rows = trendRows(points);
  const latest = points[points.length - 1];
  const values = points.map((point) => point.value);
  const limits = [latest?.refLow, latest?.refHigh].filter((limit) => typeof limit === 'number');
  const all = [...values, ...limits];
  const low = Math.min(...all);
  const high = Math.max(...all);
  // A single level still needs a span to draw on; a little room keeps the extremes off the frame.
  const room = (high - low || Math.max(Math.abs(high), 1)) * 0.1;
  const min = low - room;
  const max = high + room;
  // An open side runs to the edge of the chart: the results may all lie outside the range (#544).
  const band = limits.length
    ? { from: latest?.refLow ?? min, to: latest?.refHigh ?? max, label: 'Latest range' }
    : undefined;
  return {
    data: rows.map((row) => ({
      label: row.date,
      value: row.value,
      ...(row.status === 'low' || row.status === 'high'
        ? {
            status: 'destructive' as const,
            note: row.status === 'low' ? 'Below range' : 'Above range',
          }
        : {}),
    })),
    band,
    min,
    max,
  };
}
