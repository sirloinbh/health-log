import { useQueryClient } from '@tanstack/react-query';
import { Suspense, useEffect, useRef, useState } from 'react';

import { RetryButton } from './components/load-state/load-state';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { Notice } from './components/ui/notice';
import { SkeletonText } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { RequestError } from './lib/api';
import { lazyPage } from './lib/lazy-page';
import { useApiQuery } from './lib/query';
import { refreshAfter, useReadAfterWrites } from './lib/query-writes';
import { errorText, type NoticeValue } from './lib/use-notice';
import { LoadBoundary } from './load-boundary';
import { EntryRow, JunkSummary, MealDay, NutrientKey, Totals } from './meal-parts';
import { keyOf, pathOf } from './meal-paths';
import { useAddItem } from './use-add-item';
import { againItem } from './use-food-suggestions';
import { useMealAdd } from './use-meal-add';

const AddFoodPanel = lazyPage(() =>
  import('./add-food-panel').then((module) => module.AddFoodPanel),
);

/**
 * Adds an item to the day (#434): the recent items that add one serving in one tap, and an "Add food" panel (a bottom
 * sheet on a phone, a side drawer on a wide screen) with the food box, a servings stepper and a sticky Add button.
 */
function AddItem({
  adding,
  onAdd,
}: {
  adding: boolean;
  onAdd: (body: object) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const form = useAddItem({ adding, onAdd, onSaved: () => setOpen(false) });
  const { recent, send } = form;

  return (
    <div className="flex flex-col gap-3">
      {/* The panel (sheet, drawer, stepper) loads as its own chunk, so the entry chunk stays small. */}
      <LoadBoundary
        fallback={(retry) => (
          <>
            <Notice
              notice={{
                kind: 'error',
                text: 'Could not load the form for adding food. Try again, or reload the page.',
              }}
            />
            <RetryButton className="self-start" onRetry={retry} />
          </>
        )}
      >
        <Suspense fallback={null}>
          <AddFoodPanel form={form} adding={adding} open={open} onOpenChange={setOpen} />
        </Suspense>
      </LoadBoundary>
      {recent.data?.items.length ? (
        <ul aria-label="Recent items" className="flex flex-wrap gap-2">
          {recent.data.items.map((item) => (
            <li key={item.name}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={adding}
                aria-label={`Add ${item.name}`}
                onClick={() => void send(againItem(item), 1)}
              >
                {item.name}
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

  // The add was judged while the numbers were unknown, so their arrival counts as a change of the day (#541).
  const client = useQueryClient();
  const entries = day?.entries;
  const pending = useRef<number[]>([]);
  useEffect(() => {
    if (!entries) return;
    const arrived = entries.some(
      (entry) => entry.estimate !== 'pending' && pending.current.includes(entry.id),
    );
    pending.current = entries
      .filter((entry) => entry.estimate === 'pending')
      .map((entry) => entry.id);
    if (arrived) refreshAfter(client, pathOf(date));
  }, [entries, client, date]);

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
