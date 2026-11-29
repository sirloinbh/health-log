import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';

import { calorieText, kcalText } from './calorie-text';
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
import { Spinner } from './components/ui/spinner';
import { fullName } from './food-name';
import { spanText } from './habit-text';
import { JunkBadge } from './junk-badge';
import { type JunkPeriod, junkText } from './junk-text';
import { RequestError } from './lib/api';
import { plural } from './lib/format';
import { AddIcon, DeleteIcon, EditIcon } from './lib/icons';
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
  /** Where the numbers came from: null when not estimated (a stored food, or an older item). */
  estimate: 'pending' | 'estimated' | 'failed' | 'manual' | null;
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

function Totals({ totals, approximate }: { totals: MealDay['totals']; approximate: boolean }) {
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
      {approximate ? (
        <p className="text-body-sm text-muted-foreground">
          Totals are approximate: some numbers are estimates.
        </p>
      ) : null}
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

/** What the item's numbers are: its calories, or that an estimate is on its way or failed. */
function ItemNumbers({ entry }: { entry: Entry }) {
  if (entry.estimate === 'pending') {
    return (
      <span className="inline-flex items-center gap-1">
        <Spinner size="sm" label="Estimating" /> Estimating…
      </span>
    );
  }
  if (entry.estimate === 'failed' && entry.calories === null) return <>No estimate</>;
  const approx = entry.estimate === 'estimated' ? '≈ ' : '';
  return (
    <>
      {approx}
      {calorieText(entry.calories)}
      {entry.estimate === 'estimated' ? ' (estimated)' : null}
    </>
  );
}

/** The other nutrients of the item, for the ones that are known. */
const nutrientLine = (entry: Entry) =>
  nutrients
    .filter(({ key }) => key !== 'calories' && entry[key] !== null)
    .map(({ key, label, unit }) => `${label} ${entry[key]!.toLocaleString('en-US')}${unit}`)
    .join(' · ');

const wholeItem = (entry: Entry, key: NutrientKey) =>
  entry[key] === null ? '' : String(entry[key]);

/** The item's numbers typed by hand, for the whole item; they replace an estimate. */
function EditNumbers({
  entry,
  onSave,
  onClose,
}: {
  entry: Entry;
  onSave: (body: Partial<Record<NutrientKey, number | null>>) => Promise<boolean>;
  onClose: () => void;
}) {
  const [values, setValues] = useState(() =>
    Object.fromEntries(nutrients.map(({ key }) => [key, wholeItem(entry, key)])),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body: Partial<Record<NutrientKey, number | null>> = {};
    for (const { key, label } of nutrients) {
      if (values[key] === wholeItem(entry, key)) continue;
      const amount = parseAmount(values[key] ?? '');
      if (amount === undefined) return setError(unreadableAmount(label));
      // The server keeps one serving; a number typed for the whole item is divided by the servings.
      const perServing = amount === null ? null : Math.round((amount / entry.servings) * 100) / 100;
      if (perServing !== null && !hasTwoDecimalsAtMost(perServing)) {
        return setError(`${label} can have at most 2 decimal places`);
      }
      body[key] = perServing;
    }
    if (Object.keys(body).length === 0) return onClose();
    setError(null);
    setSaving(true);
    try {
      if (await onSave(body)) onClose();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void save(event)}
      noValidate
      aria-label={`Numbers for ${fullName(entry)}`}
      className="col-span-2 flex flex-col gap-3 rounded-md border p-3"
    >
      <p className="text-caption text-muted-foreground">
        Numbers for the whole item ({plural(entry.servings, 'serving')}). They replace the estimate.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {nutrients.map(({ key, label, unit }) => (
          <div key={key} className="flex flex-col gap-1">
            <Label htmlFor={`item-${entry.id}-${key}`}>{`${label} (${unit})`}</Label>
            <Input
              id={`item-${entry.id}-${key}`}
              inputMode="decimal"
              autoComplete="off"
              value={values[key]}
              onChange={(event) => setValues({ ...values, [key]: event.target.value })}
            />
          </div>
        ))}
      </div>
      <Notice notice={error ? { kind: 'error', text: error } : undefined} />
      <div className="flex gap-2">
        <BusyButton type="submit" busy={saving}>
          Save numbers
        </BusyButton>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function EntryRow({
  entry,
  disabled,
  onDelete,
  onSaveNumbers,
}: {
  entry: Entry;
  disabled: boolean;
  onDelete: () => Promise<unknown>;
  onSaveNumbers: (body: Partial<Record<NutrientKey, number | null>>) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const serving =
    entry.servingSize === null ? null : ` · Serving ${entry.servingSize}${entry.servingUnit ?? ''}`;
  const others = nutrientLine(entry);
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 py-2 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-col">
        <span className="flex flex-wrap items-center gap-2">
          <span className="wrap-anywhere">{fullName(entry)}</span>
          {entry.isJunk ? <JunkBadge /> : null}
        </span>
        <span className="text-caption text-muted-foreground">
          {plural(entry.servings, 'serving')}
          {serving} · <ItemNumbers entry={entry} />
        </span>
        {others ? <span className="text-caption text-muted-foreground">{others}</span> : null}
      </div>
      <div className="flex items-center">
        <Button
          variant="ghost"
          size="icon"
          disabled={disabled || entry.estimate === 'pending'}
          aria-label={`Edit numbers of ${fullName(entry)}`}
          aria-expanded={editing}
          onClick={() => setEditing((open) => !open)}
        >
          <EditIcon aria-hidden />
        </Button>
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
              <DeleteIcon aria-hidden />
            </Button>
          }
        />
      </div>
      {editing ? (
        <EditNumbers entry={entry} onSave={onSaveNumbers} onClose={() => setEditing(false)} />
      ) : null}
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
