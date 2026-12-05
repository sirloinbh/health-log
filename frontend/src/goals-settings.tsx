import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';

import { BusyButton } from './components/busy-button/busy-button';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { SkeletonText } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { Spinner } from './components/ui/spinner';
import { earliestDate, inDailyRange, isValidDate, latestDate } from './daily-date';
import {
  changeText,
  countsUntil,
  currentText,
  type Goal,
  goalFields,
  type GoalItem,
  goalItems,
  type Goals,
  type Status,
  statusText,
  toTarget,
  withoutChange,
} from './goal-text';
import { goalsKey, goalsPath } from './goals-shared';
import { RequestError } from './lib/api';
import { type ApiRequest, useApiMutation, useApiQuery } from './lib/query';
import { errorText, type NoticeValue, useNotice } from './lib/use-notice';
import { parseAmount, unreadableAmount } from './number-input';
import { asRequest, putAnswer, useReadAfterWrites } from './writes';

const badgeVariant = {
  met: 'success',
  missed: 'warning',
  unknown: 'secondary',
  none: 'outline',
} as const satisfies Record<Status, string>;

export function StatusBadge({ status }: { status: Status }) {
  return <Badge variant={badgeVariant[status]}>{statusText[status]}</Badge>;
}

const sinceText = (from: string) => `From ${from}`;

function GoalForm({
  item,
  goal,
  today,
  onSaved,
}: {
  item: GoalItem;
  goal: Goal;
  today: string;
  onSaved: (goals: Goals) => void;
}) {
  const field = goalFields[item];
  const [value, setValue] = useState(() => (goal ? String(goal.target) : ''));
  const [from, setFrom] = useState(today);
  const client = useQueryClient();
  // The answer is all the goals; it goes into the cache, over any read that left before it.
  const write = useApiMutation<Goals, ApiRequest>(asRequest, {
    onSuccess: (goals) => putAnswer(client, goalsKey, goals),
  });
  const saving = write.isPending;
  const { notice, error, clear } = useNotice();
  const id = `goal-${item}`;

  const save = async (target: number | null) => {
    // Both buttons stay pressable while saving (#126), and Enter in a field submits too.
    if (saving) return;
    if (!isValidDate(from)) {
      error('Choose the date the goal takes effect');
      return;
    }
    // The same days the daily page can show (#50), so every goal can be seen judged.
    if (!inDailyRange(from)) {
      error(`The start date must be between ${earliestDate} and ${latestDate}`);
      return;
    }
    // A repeated failure then appears anew and is announced again (as in #98).
    clear();
    try {
      const goals = await write.mutateAsync({
        path: `${goalsPath}/${item}`,
        method: 'PUT',
        body: { from, target },
      });
      toast.success(target === null ? 'Goal turned off' : 'Goal saved');
      onSaved(goals);
    } catch (cause) {
      error(cause);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const typed = parseAmount(value);
    if (typed === null) {
      error(`Enter ${field.label.toLowerCase()}`);
      return;
    }
    if (typed === undefined) {
      error(unreadableAmount(field.label));
      return;
    }
    const target = toTarget(item, typed);
    if (typeof target === 'string') {
      error(target);
      return;
    }
    void save(target);
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Label htmlFor={`${id}-target`}>{`${field.label} (${field.unit})`}</Label>
            <Input
              id={`${id}-target`}
              inputMode="decimal"
              autoComplete="off"
              readOnly={saving}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-from`}>Start date</Label>
          <Input
            id={`${id}-from`}
            type="date"
            min={earliestDate}
            max={latestDate}
            readOnly={saving}
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </div>
      </div>
      <Notice notice={notice} />
      <div className="flex flex-wrap gap-2">
        <BusyButton type="submit" busy={saving} aria-busy={saving || undefined}>
          {saving ? <Spinner size="sm" label="Saving" /> : null}
          Save
        </BusyButton>
        {goal ? (
          <BusyButton type="button" variant="outline" busy={saving} onClick={() => void save(null)}>
            Turn the goal off from the start date
          </BusyButton>
        ) : null}
      </div>
    </form>
  );
}

function GoalHistory({
  item,
  goals,
  onRemoved,
}: {
  item: GoalItem;
  goals: Goals;
  onRemoved: (from: string) => void;
}) {
  const remover = useApiMutation<unknown, ApiRequest>(asRequest);
  const changes = goals.history.filter((change) => change.item === item);
  if (changes.length === 0) return null;

  const remove = async (from: string) => {
    try {
      await remover.mutateAsync({ path: `${goalsPath}/${item}/${from}`, method: 'DELETE' });
    } catch (cause) {
      // Already gone counts as removed; anything else keeps the dialog open with the reason.
      if (!(cause instanceof RequestError && cause.status === 404)) {
        toast.error(errorText(cause));
        throw cause;
      }
    }
    toast.success('Change deleted');
    onRemoved(from);
  };

  return (
    <section aria-label={`${goalFields[item].title} goal changes`} className="flex flex-col gap-2">
      <p className="text-body-sm font-medium">Changes</p>
      <ul className="flex flex-col gap-2 text-body-sm">
        {changes.map((change) => (
          <li key={change.from} className="flex flex-wrap items-center justify-between gap-2">
            <span className="break-keep">
              {sinceText(change.from)} {changeText(item, change.target)}
              {/* A sober change later this week already judges this week, so it is not to come. */}
              {change.from > countsUntil(goals, item) ? (
                <span className="text-muted-foreground"> (upcoming)</span>
              ) : null}
            </span>
            <ConfirmDialog
              title="Delete this change?"
              description={
                // A sober goal judges whole weeks, so a deleted change stops counting from the
                // Monday of its week.
                item === 'sober_days'
                  ? 'Deleting it judges weeks from the week containing that date by the previous goal.'
                  : 'Deleting it judges days from that date by the previous goal.'
              }
              onConfirm={() => remove(change.from)}
              trigger={
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Delete ${change.from} ${goalFields[item].title} goal change`}
                >
                  Delete
                </Button>
              }
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GoalsSettings() {
  const client = useQueryClient();
  // Where focus goes when the button that had it is gone: the section, or one goal's card.
  const [focusOn, setFocusOn] = useState<{ target: 'section' | GoalItem; count: number }>({
    target: 'section',
    count: 0,
  });
  const headings = useRef<Partial<Record<'section' | GoalItem, HTMLElement | null>>>({});
  const moveFocus = (target: 'section' | GoalItem) =>
    setFocusOn((current) => ({ target, count: current.count + 1 }));

  // A change from before leaving the page may still be on its way; read after it lands.
  const ready = useReadAfterWrites(goalsPath);
  const query = useApiQuery<Goals>(goalsKey, goalsPath, { enabled: ready });
  const goals = ready ? query.data : undefined;
  // A failed read after a delete keeps the goals on screen. Hidden while trying again, so a
  // repeated failure is announced anew.
  const notice: NoticeValue | undefined =
    query.isError && !query.isFetching
      ? { kind: 'error', text: errorText(query.error) }
      : undefined;
  // One read at a time: pressing again while it is on its way does not start another.
  const load = () => void query.refetch({ cancelRefetch: false });

  // A save refills its form and a delete redraws its list, so the pressed button is gone by then.
  useEffect(() => {
    if (!focusOn.count) return;
    const timer = setTimeout(() => headings.current[focusOn.target]?.focus(), 0);
    return () => clearTimeout(timer);
  }, [focusOn, goals]);

  return (
    <section aria-labelledby="goals-title" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2
          id="goals-title"
          ref={(element) => {
            headings.current.section = element;
          }}
          tabIndex={-1}
          className="outline-none"
        >
          Goals
        </h2>
      </div>
      <Notice notice={notice} />
      {/* A failed read after a delete keeps the goals on screen, and can be tried again too. */}
      {notice ? (
        <Button
          variant="outline"
          className="self-start"
          onClick={() => {
            void load();
            // Trying again removes this button, which would drop keyboard focus to the page.
            moveFocus('section');
          }}
        >
          Try again
        </Button>
      ) : null}
      {!notice && goals === undefined ? (
        <div role="status" aria-busy="true" aria-label="Loading goals">
          <SkeletonText lines={3} />
        </div>
      ) : null}
      {goals ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {goalItems.map((item) => {
            const goal = goals.current[item];
            return (
              <Card key={item}>
                <CardHeader>
                  <div
                    ref={(element) => {
                      headings.current[item] = element;
                    }}
                    tabIndex={-1}
                    className="outline-none"
                  >
                    <CardTitle asHeading="h3">{goalFields[item].title}</CardTitle>
                  </div>
                  <CardDescription>{currentText(goals, item)}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {/* A new key per answer refills the form from what was saved. */}
                  <GoalForm
                    key={`${goal?.from}-${goal?.target}`}
                    item={item}
                    goal={goal}
                    today={goals.today}
                    onSaved={() => {
                      // The answer is in the cache already, over any read still on its way.
                      moveFocus(item);
                    }}
                  />
                  <GoalHistory
                    item={item}
                    goals={goals}
                    onRemoved={(from) => {
                      client.setQueryData<Goals>(
                        goalsKey,
                        (current) => current && withoutChange(current, item, from),
                      );
                      // Then the server's own answer, in case anything else changed meanwhile. Each
                      // delete reads again, and a newer read replaces an older one on its way (#202).
                      void client.invalidateQueries({ queryKey: goalsKey });
                      moveFocus(item);
                    }}
                  />
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
