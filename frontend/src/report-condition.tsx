import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './components/table/table';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { plural } from './lib/format';
import {
  type ConditionGroup,
  type ConditionSplit,
  fewConditionDays,
  type Report,
  scoreAverageText,
} from './report-text';

const comparisons = [
  {
    key: 'shortSleep',
    title: 'Short sleep',
    yes: 'Slept little',
    no: 'Slept well or normal',
  },
  { key: 'drinking', title: 'Drinking', yes: 'After drinking', no: 'After no drinking' },
  {
    key: 'muchSugar',
    title: 'Sugar',
    yes: 'After a lot of sugar',
    no: 'After a day without much sugar',
  },
] as const;

const columns = [
  { key: 'mood', title: 'Mood' },
  { key: 'energy', title: 'Energy' },
  { key: 'stress', title: 'Stress' },
] as const;

function GroupRow({ label, group }: { label: string; group: ConditionGroup }) {
  return (
    <TableRow>
      <TableHead scope="row">
        {label} <span className="text-muted-foreground">({plural(group.days, 'day')})</span>
      </TableHead>
      {columns.map(({ key }) => (
        <TableCell key={key} numeric>
          {scoreAverageText(group[key].average)}
        </TableCell>
      ))}
    </TableRow>
  );
}

function Comparison({
  title,
  yes,
  no,
  split,
}: {
  title: string;
  yes: string;
  no: string;
  split: ConditionSplit;
}) {
  const thin = Math.min(split.with.days, split.without.days) < fewConditionDays;
  return (
    <section aria-label={title} className="flex flex-col gap-2 text-body-sm">
      <h3 className="font-medium">{title}</h3>
      {thin ? (
        <p className="text-muted-foreground">
          Too few days to compare. It needs at least {plural(fewConditionDays, 'day')} with a score
          on each side; there are {split.with.days} and {split.without.days} so far.
        </p>
      ) : (
        <Table label={`Average condition by ${title.toLowerCase()}`}>
          <TableCaption className="sr-only">{`Average condition by ${title.toLowerCase()}`}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Group</TableHead>
              {columns.map(({ key, title: column }) => (
                <TableHead key={key} scope="col" numeric>
                  {column}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            <GroupRow label={yes} group={split.with} />
            <GroupRow label={no} group={split.without} />
          </TableBody>
        </Table>
      )}
    </section>
  );
}

export function ConditionAfter({ report }: { report: Report }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2">Condition the next day</CardTitle>
        <CardDescription className="break-keep">
          Average scores from 1 to 5. This shows a relationship only; it does not establish a cause.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {comparisons.map(({ key, ...words }) => (
          <Comparison key={key} {...words} split={report.conditionAfter[key]} />
        ))}
      </CardContent>
    </Card>
  );
}
