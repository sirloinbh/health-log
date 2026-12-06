import { useEffect, useRef, useState } from 'react';

import { BusyButton } from './components/busy-button/busy-button';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { Checkbox } from './components/ui/checkbox';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { SkeletonText } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { RequestError } from './lib/api';
import { AddIcon } from './lib/icons';
import { useApiQuery } from './lib/query';
import { useReadAfterWrites } from './lib/query-writes';
import { errorText, type NoticeValue } from './lib/use-notice';
import { EntryRow, JunkSummary, MealDay, NutrientKey, Totals } from './meal-parts';
import { keyOf, pathOf } from './meal-paths';
import { useAddItem } from './use-add-item';
import { useMealAdd } from './use-meal-add';

/** The text field, the amount and the one-tap suggestions that add an item to the day. */
function AddItem({
  adding,
  onAdd,
}: {
  adding: boolean;
  onAdd: (body: object) => Promise<boolean>;
}) {
  const {
    recent,
    name,
    setName,
    servings,
    setServings,
    isJunk,
    setIsJunk,
    error,
    field,
    send,
    submit,
  } = useAddItem({ adding, onAdd });

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-3">
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="meal-name">What did you eat?</Label>
            <Input
              id="meal-name"
              ref={field}
              value={name}
              maxLength={100}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="meal-amount">Amount</Label>
            <Input
              id="meal-amount"
              inputMode="decimal"
              autoComplete="off"
              value={servings}
              onChange={(event) => setServings(event.target.value)}
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="meal-junk"
            checked={isJunk}
            onCheckedChange={(checked) => setIsJunk(checked === true)}
          />
          <Label htmlFor="meal-junk">Junk food</Label>
        </div>
        <Notice notice={error ? { kind: 'error', text: error } : undefined} />
        <BusyButton type="submit" className="self-start" busy={adding}>
          <AddIcon aria-hidden />
          Add
        </BusyButton>
      </form>
      {recent.data?.items.length ? (
        <ul aria-label="Recent items" className="flex flex-wrap gap-2">
          {recent.data.items.map(({ name: item }) => (
            <li key={item}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={adding}
                aria-label={`Add ${item}`}
                onClick={() => void send(item, 1, false)}
              >
                {item}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// The daily page gives this a key per date, so nothing here outlives the day it was loaded for.
export function MealCard({ date }: { date: string }) {
  const [moveFocus, setMoveFocus] = useState(0);
  const heading = useRef<HTMLDivElement>(null);
  const { write, adding, add, live } = useMealAdd(date);
  // A meal added before leaving this day may still be on its way; read after it lands.
  const ready = useReadAfterWrites(pathOf(date));
  const query = useApiQuery<MealDay>(keyOf(date), pathOf(date), { enabled: ready });
  const day = ready ? query.data : undefined;
  // A failed read keeps the day on screen if there is one, and can be tried again. A change's answer replaces the
  // failure, as it is the newer day.
  const notice: NoticeValue | undefined = query.isError
    ? { kind: 'error', text: errorText(query.error) }
    : undefined;
  /** One read at a time: pressing again while it is on its way does not start another. Resolves to whether it read. */
  const load = async () => !(await query.refetch({ cancelRefetch: false })).isError;

  // An item being estimated shows its numbers when they arrive: read the day again every few seconds.
  const waiting = day?.entries.some((entry) => entry.estimate === 'pending') ?? false;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void query.refetch({ cancelRefetch: false }), 2500);
    return () => clearInterval(timer);
  }, [waiting, query]);

  // The delete button is gone by now, and a closing dialog restores focus on a timer first.
  useEffect(() => {
    if (!moveFocus) return;
    const timer = setTimeout(() => heading.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [moveFocus]);

  const remove = async (id: number) => {
    try {
      await write.mutateAsync({ path: `${pathOf(date)}/entries/${id}`, method: 'DELETE' });
    } catch (cause) {
      if (!(cause instanceof RequestError && cause.status === 404)) {
        // Keeps the dialog open with the reason.
        toast.error(errorText(cause));
        throw cause;
      }
      // Already gone counts as deleted, but the list and totals are out of date.
      if (live.current && !(await load())) return;
    }
    toast.success('Deleted');
    setMoveFocus((count) => count + 1);
  };

  const saveNumbers = async (id: number, body: Partial<Record<NutrientKey, number | null>>) => {
    try {
      await write.mutateAsync({ path: `${pathOf(date)}/entries/${id}`, method: 'PATCH', body });
      toast.success('Numbers saved');
      return true;
    } catch (cause) {
      toast.error(errorText(cause));
      throw cause;
    }
  };

  return (
    <Card>
      <CardHeader>
        <div ref={heading} tabIndex={-1} className="outline-none">
          <CardTitle asHeading="h2">What I ate</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Notice notice={notice} />
        {notice ? (
          <Button
            variant="outline"
            className="self-start"
            onClick={() => {
              void load();
              // Trying again removes this button, which would drop keyboard focus to the page.
              setMoveFocus((count) => count + 1);
            }}
          >
            Try again
          </Button>
        ) : null}
        {!notice && !day ? (
          <div role="status" aria-busy="true" aria-label="Loading what was eaten">
            <SkeletonText lines={2} />
          </div>
        ) : null}
        {day ? (
          <>
            <Totals
              totals={day.totals}
              approximate={day.entries.some((entry) => entry.estimate === 'estimated')}
            />
            <JunkSummary junk={day.junk} />
            {day.entries.length === 0 ? (
              <p className="text-body-sm text-muted-foreground">Nothing recorded yet.</p>
            ) : (
              <ul aria-label="Eaten today" className="flex flex-col divide-y">
                {day.entries.map((entry) => (
                  <EntryRow
                    key={entry.id}
                    entry={entry}
                    disabled={adding}
                    onDelete={() => remove(entry.id)}
                    onSaveNumbers={(body) => saveNumbers(entry.id, body)}
                  />
                ))}
              </ul>
            )}
            <AddItem adding={adding} onAdd={add} />
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
