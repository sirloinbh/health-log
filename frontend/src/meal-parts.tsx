import { type FormEvent, useState } from 'react';

import { calorieText, kcalText } from './calorie-text';
import { BusyButton } from './components/busy-button/busy-button';
import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { Spinner } from './components/ui/spinner';
import { fullName } from './food-name';
import { spanText } from './habit-text';
import { JunkBadge } from './junk-badge';
import { type JunkPeriod, junkText } from './junk-text';
import { plural } from './lib/format';
import { DeleteIcon, EditIcon } from './lib/icons';
import { errorText } from './lib/use-notice';
import { hasTwoDecimalsAtMost, parseAmount, unreadableAmount } from './number-input';
import { useReportUnsaved } from './unsaved-forms';

const nutrients = [
  { key: 'calories', label: 'Calories', unit: 'kcal' },
  { key: 'carbs', label: 'Carbs', unit: 'g' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'sugars', label: 'Sugars', unit: 'g' },
  { key: 'sodium', label: 'Sodium', unit: 'mg' },
] as const;

export type NutrientKey = (typeof nutrients)[number]['key'];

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

// Calories read like every other calorie amount, rounded and grouped (#281); the gram and
// milligram totals keep the API's value.
const totalText = (key: (typeof nutrients)[number]['key'], value: number | null, unit: string) =>
  value === null ? 'No value' : key === 'calories' ? kcalText(value) : `${value}${unit}`;

export function Totals({
  totals,
  approximate,
}: {
  totals: MealDay['totals'];
  approximate: boolean;
}) {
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

export function JunkSummary({ junk }: { junk: MealDay['junk'] }) {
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
  useReportUnsaved(!saving && nutrients.some(({ key }) => values[key] !== wholeItem(entry, key)));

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

export function EntryRow({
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
