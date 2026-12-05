import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { dietText } from './check-text';
import { addDays } from './components/period-nav/periods';
import { Button } from './components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { Notice } from './components/ui/notice';
import { SkeletonText } from './components/ui/skeleton';
import { Spinner } from './components/ui/spinner';
import {
  actualText,
  type GoalDay,
  type GoalDayItem,
  goalFields,
  type GoalItem,
  goalSettingsPath,
  targetText,
  unknownReason,
} from './goal-text';
import { StatusBadge } from './goals-settings';
import { dayKey, goalsPath } from './goals-shared';
import { useApiQuery } from './lib/query';
import { errorText, type NoticeValue } from './lib/use-notice';
import { onWriteSettled, useReadAfterWrites } from './writes';

const groups: {
  title: string;
  items: GoalItem[];
  check?: (checks: GoalDay['checks']) => string;
}[] = [
  {
    title: 'Diet',
    items: ['calories', 'protein'],
    check: (checks) => dietText(checks?.dietLevel ?? null),
  },
  { title: 'Alcohol-free', items: ['sober_days'] },
];

function Verdict({ day }: { day: GoalDayItem }) {
  const { title } = goalFields[day.item];
  return (
    <li className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{title}</span>
        {day.goal && day.status ? (
          <StatusBadge status={day.status} />
        ) : (
          <span className="text-muted-foreground">No goal</span>
        )}
      </div>
      <p className="break-keep text-muted-foreground">
        {actualText(day)}
        {day.goal ? ` · Goal: ${targetText(day.item, day.goal.target)}` : null}
      </p>
      {day.status === 'unknown' ? (
        <p className="text-caption text-muted-foreground">{unknownReason(day.item)}</p>
      ) : null}
    </li>
  );
}

// The daily page gives this a key per date, so nothing here outlives the day it was loaded for.
// Every write that can change this day's verdicts. Sober days count the Monday-to-Sunday week, so
// any day of that week's alcohol check can.
const judgedPaths = (date: string) => {
  const sinceMonday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const week = Array.from(
    { length: 7 },
    (_, day) => `/api/checks/${addDays(date, day - sinceMonday)}`,
  );
  return [`/api/meals/${date}`, `/api/checks/${date}`, ...week, goalsPath];
};

// A write under a path that starts with one of these, as useReadAfterWrites matches them.
const judges = (date: string, path: string) =>
  judgedPaths(date).some((prefix) => path.startsWith(prefix));

export function GoalsCard({ date }: { date: string }) {
  const client = useQueryClient();
  // Only a read the person asked for says so. Saving each meal would otherwise have a screen reader
  // announce "Re-judging" from this card while they work in another one.
  const [asked, setAsked] = useState(false);
  // Saves still on their way in the cards this judges, or to the goals, would be missed.
  const ready = useReadAfterWrites(...judgedPaths(date));
  // Read on every mount: saves made while no card listened (another day open, say) change this too.
  const query = useApiQuery<GoalDay>(dayKey(date), `${goalsPath}/days/${date}`, {
    enabled: ready,
    staleTime: 0,
  });
  const day = ready ? query.data : undefined;
  const loading = !ready || query.isFetching;
  // Hidden while reading again, so a repeated failure is announced anew.
  const notice: NoticeValue | undefined =
    query.isError && !query.isFetching
      ? { kind: 'error', text: errorText(query.error) }
      : undefined;
  // A newer read replaces one still on its way, so a late answer from before a save is not shown.
  const load = () => query.refetch();

  // A save in another card of this day, or of this week's alcohol checks, changes what this judges.
  useEffect(
    () =>
      onWriteSettled(client, (path) => {
        if (judges(date, path)) void client.invalidateQueries({ queryKey: dayKey(date) });
      }),
    [client, date],
  );

  const byItem = new Map(day?.items.map((entry) => [entry.item, entry]));
  const noGoal = day ? day.items.every((entry) => entry.goal === null) : false;

  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2">Goal results</CardTitle>
        <CardDescription>
          Automatic judgments use the goals you set; manual checks are your answers in the daily
          check.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Notice notice={notice} />
        {day === undefined && !notice ? (
          <div role="status" aria-busy="true" aria-label="Loading goal results">
            <SkeletonText lines={3} />
          </div>
        ) : null}
        {day ? (
          <>
            {noGoal ? (
              <p className="text-body-sm text-muted-foreground">
                No goals set yet.{' '}
                <Link to={goalSettingsPath} className="underline underline-offset-4">
                  Set goals in Settings
                </Link>
              </p>
            ) : null}
            {groups.map((group) => (
              <section
                key={group.title}
                aria-label={group.title}
                className="flex flex-col gap-2 border-t pt-3 text-body-sm first-of-type:border-t-0 first-of-type:pt-0"
              >
                <ul className="flex flex-col gap-3">
                  {group.items.map((item) => {
                    const entry = byItem.get(item);
                    return entry ? <Verdict key={item} day={entry} /> : null;
                  })}
                </ul>
                {group.check ? (
                  <p className="break-keep">
                    <span className="text-muted-foreground">Manual check: </span>
                    {group.check(day.checks)}
                  </p>
                ) : null}
              </section>
            ))}
          </>
        ) : null}
        {/* Saves in this page's cards read again on their own (#104); this is for anything else, such as another tab. */}
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          // Not disabled: a disabled button drops the focus of whoever pressed it.
          aria-busy={(loading && asked) || undefined}
          onClick={() => {
            // A read the person already asked for is on its way. A quiet one started by a save
            // may have gone out before what they want to see, so pressing replaces it.
            if (loading && asked) return;
            setAsked(true);
            void load().finally(() => setAsked(false));
          }}
        >
          {loading && asked && day ? <Spinner size="sm" label="Re-judging" /> : null}
          {day === undefined && notice ? 'Try again' : 'Re-judge'}
        </Button>
      </CardContent>
    </Card>
  );
}
