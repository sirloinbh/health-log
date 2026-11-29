import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';

import { calorieText, kcalText } from './calorie-text';
import { fullName } from './combo-text';
import { BusyButton } from './components/busy-button/busy-button';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { Checkbox } from './components/ui/checkbox';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { SkeletonText } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { spanText } from './habit-text';
import { JunkBadge } from './junk-badge';
import { type JunkPeriod, junkText } from './junk-text';
import { RequestError } from './lib/api';
import { plural } from './lib/format';
import { apiKey, useApiQuery } from './lib/query';
import { errorText, type NoticeValue } from './lib/use-notice';
import { hasTwoDecimalsAtMost, parseAmount, unreadableAmount } from './number-input';
import { useMealAdd } from './use-meal-add';
import { useReadAfterWrites } from './writes';

const nutrients = [
  { key: 'calories', label: 'Calories', unit: 'kcal' },
  { key: 'carbs', label: 'Carbs', unit: 'g' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'sugars', label: 'Sugars', unit: 'g' },
  { key: 'sodium', label: 'Sodium', unit: 'mg' },
] as const;

type NutrientKey = (typeof nutrients)[number]['key'];

type Entry = Record<NutrientKey, number | null> & {
  id: number;
  name: string;
  brand: string | null;
  servings: number;
  servingSize: number | null;
  servingUnit: string | null;
  /** The mark when it was recorded; changing the food later leaves it as it was. */
  isJunk: boolean;
};

export type MealDay = {
  entries: Entry[];
  totals: Record<NutrientKey, { value: number | null; missing: number }>;
  junk: { week: JunkPeriod; month: JunkPeriod };
};

const pathOf = (date: string) => `/api/meals/${date}`;
const keyOf = (date: string) => apiKey(pathOf(date));

// Calories read like every other calorie amount, rounded and grouped (#281); the gram and
// milligram totals keep the API's value.
const totalText = (key: (typeof nutrients)[number]['key'], value: number | null, unit: string) =>
  value === null ? 'No value' : key === 'calories' ? kcalText(value) : `${value}${unit}`;

function Totals({ totals }: { totals: MealDay['totals'] }) {
  const incomplete = nutrients.filter(({ key }) => totals[key].missing > 0);
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-body-sm sm:grid-cols-3">
        {nutrients.map(({ key, label, unit }) => (
          <div key={key}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{totalText(key, totals[key].value, unit)}</dd>
          </div>
        ))}
      </dl>
      {incomplete.length > 0 ? (
        <p className="text-body-sm break-keep text-muted-foreground">
          Some foods have unknown values, so these totals leave them out:{' '}
          {incomplete
            .map(({ key, label }) => `${label} ${plural(totals[key].missing, 'food')}`)
            .join(', ')}
        </p>
      ) : null}
    </div>
  );
}

function JunkSummary({ junk }: { junk: MealDay['junk'] }) {
  return (
    <section aria-labelledby="meal-junk-heading" className="flex flex-col gap-1 text-body-sm">
      <h3 id="meal-junk-heading" className="font-semibold">
        Junk food
      </h3>
      {(
        [
          ['This week', junk.week],
          ['This month', junk.month],
        ] as const
      ).map(([title, period]) => (
        <p key={title} className="break-keep">
          {title} <span className="text-muted-foreground">{spanText(period)}</span>:{' '}
          {junkText(period)}
        </p>
      ))}
    </section>
  );
}

function EntryRow({
  entry,
  disabled,
  onDelete,
}: {
  entry: Entry;
  disabled: boolean;
  onDelete: () => Promise<unknown>;
}) {
  const serving =
    entry.servingSize === null ? null : ` · Serving ${entry.servingSize}${entry.servingUnit ?? ''}`;
  return (
    <li className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-col">
        <span className="flex flex-wrap items-center gap-2">
          <span className="wrap-anywhere">{fullName(entry)}</span>
          {entry.isJunk ? <JunkBadge /> : null}
        </span>
        <span className="text-caption text-muted-foreground">
          {plural(entry.servings, 'serving')}
          {serving} · {calorieText(entry.calories)}
        </span>
      </div>
      <ConfirmDialog
        title="Delete this item?"
        description={
          <span className="wrap-anywhere">{`'${fullName(entry)}' will be deleted.`}</span>
        }
        onConfirm={onDelete}
        trigger={
          <Button
            variant="ghost"
            size="icon"
            disabled={disabled}
            aria-label={`Delete ${fullName(entry)}`}
          >
            <Trash2 aria-hidden />
          </Button>
        }
      />
    </li>
  );
}

const recentKey = apiKey('/api/meals/recent');

/** The text field, the amount and the one-tap suggestions that add an item to the day. */
function AddItem({
  adding,
  onAdd,
}: {
  adding: boolean;
  onAdd: (body: object) => Promise<boolean>;
}) {
  const client = useQueryClient();
  const recent = useApiQuery<{ items: { name: string }[] }>(recentKey, '/api/meals/recent');
  const [name, setName] = useState('');
  const [servings, setServings] = useState('1');
  const [isJunk, setIsJunk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);

  const send = async (itemName: string, amount: number, junk: boolean) => {
    setError(null);
    try {
      const added = await onAdd({
        name: itemName,
        servings: amount,
        ...(junk ? { isJunk: true } : {}),
      });
      if (added) void client.invalidateQueries({ queryKey: recentKey, exact: true });
      return added;
    } catch (cause) {
      setError(errorText(cause));
      return false;
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (adding) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter what you ate');
      return;
    }
    const amount = parseAmount(servings);
    if (amount === undefined) return setError(unreadableAmount('Amount'));
    if (amount === null || !(amount > 0)) return setError('The amount must be greater than 0');
    if (!hasTwoDecimalsAtMost(amount))
      return setError('The amount can have at most 2 decimal places');
    const saved = await send(trimmed, amount, isJunk);
    if (saved) {
      // Anything typed while waiting is the next item, not this one.
      setName((current) => (current === name ? '' : current));
      setIsJunk(false);
      field.current?.focus();
    }
  };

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
          <Plus aria-hidden />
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
            <Totals totals={day.totals} />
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
