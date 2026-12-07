import { useState } from 'react';

import { BrushChart } from './components/chart/brush-chart';
import { LineChart } from './components/chart/chart';
import type { BrushRange } from './components/chart/chart-data';
import { DataTable } from './components/table/data-table';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { Label } from './components/ui/label';
import { NativeSelect } from './components/ui/native-select';
import { Notice } from './components/ui/notice';
import { labsPath, rangeText } from './lab-text';
import {
  chartOf,
  mixedUnits,
  optionText,
  type TestName,
  type Trend,
  type TrendPoint,
  trendRows,
  unitsOf,
} from './lab-trend';
import { apiKey, useApiQuery } from './lib/query';
import { errorText } from './lib/use-notice';

const statusWord = { low: 'Below range', normal: 'In range', high: 'Above range' } as const;

function TrendChart({ name, points }: { name: string; points: TrendPoint[] }) {
  const chart = chartOf(points);
  const last = points.at(-1);
  const unit = last && unitsOf(points).length === 1 ? ` (${last.unit})` : '';
  return (
    <LineChart
      title={`${name}${unit}`}
      valueLabel="Result"
      data={chart.data}
      band={chart.band}
      min={chart.min}
      max={chart.max}
      className="max-w-xl"
    />
  );
}

function TrendView({ trend }: { trend: Trend }) {
  // The period brush (#437): the chart, the range note and the table follow it; the brush itself always shows every result.
  const [brush, setBrush] = useState<BrushRange | null>(null);
  const all = trend.points;
  const points = brush ? all.slice(brush.start, brush.end + 1) : all;
  const latest = points.at(-1);
  if (!latest) {
    return <p className="text-body-sm text-muted-foreground">No results for this test.</p>;
  }
  const rows = trendRows(points);
  const range = rangeText(latest);
  return (
    <div className="flex flex-col gap-3">
      {points.length === 1 ? (
        <p className="text-body-sm text-muted-foreground">
          Only one result so far, so there is no trend yet.
        </p>
      ) : null}
      {mixedUnits(points) ? (
        <p role="note" className="text-body-sm text-muted-foreground">
          This test was recorded with different units ({unitsOf(points).join(', ')}). Changes are
          shown only between results with the same unit.
        </p>
      ) : null}
      {all.length > 1 ? (
        <BrushChart
          title={`${trend.name}: all results`}
          variant="line"
          showTotal={false}
          data={all.map((item) => ({ label: item.date, value: item.value }))}
          range={brush}
          onRangeChange={setBrush}
          className="max-w-xl"
        />
      ) : null}
      <TrendChart name={trend.name} points={points} />
      {range ? (
        <p className="text-caption text-muted-foreground">
          The shaded band is the latest result&apos;s range. {range}.
        </p>
      ) : null}
      <DataTable
        caption={`Results of ${trend.name} over time`}
        rows={rows}
        rowKey={(row) => String(row.id)}
        filterable={false}
        columnToggle={false}
        pageSize={12}
        columns={[
          {
            id: 'date',
            header: 'Date',
            value: (row) => row.date,
            cell: (row) => <span className="whitespace-nowrap">{row.date}</span>,
          },
          {
            id: 'result',
            header: 'Result',
            value: (row) => row.value,
            cell: (row) => (
              <span className="whitespace-nowrap">
                {row.value}
                {row.unit ? ` ${row.unit}` : ''}
              </span>
            ),
          },
          {
            id: 'change',
            header: 'Change',
            cell: (row) => <span className="whitespace-nowrap">{row.change ?? '—'}</span>,
          },
          {
            id: 'range',
            header: 'Range',
            value: (row) => (row.status ? statusWord[row.status] : null),
            cell: (row) => (
              <span className="whitespace-nowrap">{row.status ? statusWord[row.status] : '—'}</span>
            ),
          },
        ]}
      />
    </div>
  );
}

/** One test over the years: pick a recorded test, see its values with the reference range. */
export function LabTrendCard() {
  const names = useApiQuery<{ names: TestName[] }>(apiKey(labsPath, 'names'), `${labsPath}/names`);
  const [chosen, setChosen] = useState('');
  const list = names.data?.names ?? [];
  // A test whose last result was deleted drops out of the list, and so out of the choice.
  const selected = list.some((item) => item.name === chosen) ? chosen : '';
  const trend = useApiQuery<Trend>(
    apiKey(labsPath, 'trend', selected),
    `${labsPath}/trend?name=${encodeURIComponent(selected)}`,
    { enabled: selected !== '' },
  );
  const failed = names.isError
    ? errorText(names.error)
    : selected && trend.isError
      ? errorText(trend.error)
      : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2">Trend over time</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {list.length === 0 && !names.isError ? (
          <p className="text-body-sm text-muted-foreground">
            {names.isPending ? 'Loading…' : 'Record a result to see how a test changes over time.'}
          </p>
        ) : (
          <div className="flex max-w-md flex-col gap-2">
            <Label htmlFor="lab-trend-name">Test</Label>
            <NativeSelect
              id="lab-trend-name"
              value={selected}
              onChange={(event) => setChosen(event.target.value)}
            >
              <option value="">Choose a test</option>
              {list.map((item) => (
                <option key={item.name} value={item.name}>
                  {optionText(item)}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
        <Notice notice={failed ? { kind: 'error', text: failed } : undefined} />
        {selected && trend.isPending && !trend.isError ? (
          <p role="status" className="text-body-sm text-muted-foreground">
            Loading…
          </p>
        ) : null}
        {selected && trend.data ? <TrendView key={trend.data.name} trend={trend.data} /> : null}
      </CardContent>
    </Card>
  );
}
