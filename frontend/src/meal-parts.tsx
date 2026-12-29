import { calorieText, kcalText } from './calorie-text';
import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Spinner } from './components/ui/spinner';
import { EditItem } from './edit-item';
import { fullName } from './food-name';
import { spanText } from './habit-text';
import { JunkBadge } from './junk-badge';
import { type JunkPeriod, junkText } from './junk-text';
import { plural } from './lib/format';
import { DeleteIcon, EditIcon } from './lib/icons';
import { type Entry, type EntryEdit, type NutrientKey, nutrients } from './meal-entry';
import { useInlineEdit } from './use-inline-edit';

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

export function EntryRow({
  entry,
  disabled,
  onDelete,
  onSave,
}: {
  entry: Entry;
  disabled: boolean;
  onDelete: () => Promise<unknown>;
  onSave: (body: EntryEdit) => Promise<void>;
}) {
  const locked = disabled || entry.estimate === 'pending';
  const { editing, editButton, toggle, close } = useInlineEdit(locked);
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
          ref={editButton}
          variant="ghost"
          size="icon"
          disabled={locked}
          aria-label={`Edit ${fullName(entry)}`}
          aria-expanded={editing}
          onClick={toggle}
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
      {editing ? <EditItem entry={entry} onSave={onSave} onClose={close} /> : null}
    </li>
  );
}
