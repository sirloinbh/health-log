import { type FormEvent, useState } from 'react';

import { BusyButton } from './components/busy-button/busy-button';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { fullName } from './food-name';
import { plural } from './lib/format';
import { errorText } from './lib/use-notice';
import { type Entry, type EntryEdit, type NutrientKey, nutrients } from './meal-entry';
import { parseAmount, parseServings, unreadableAmount } from './number-input';
import { ServingFields } from './serving-fields';
import { useReportUnsaved } from './unsaved-forms';

const twoDecimals = (value: number) => Math.round(value * 100) / 100;

/** Changes one item: its amount, its junk food mark and its numbers, typed for the whole item. */
export function EditItem({
  entry,
  onSave,
  onClose,
}: {
  entry: Entry;
  onSave: (body: EntryEdit) => Promise<void>;
  onClose: () => void;
}) {
  const [servings, setServings] = useState(String(entry.servings));
  const [isJunk, setIsJunk] = useState(entry.isJunk);
  const [typed, setTyped] = useState<Partial<Record<NutrientKey, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Until the amount can be read, the numbers stay those of the saved amount.
  const amount = parseServings(servings);
  const count = typeof amount === 'number' ? amount : entry.servings;
  /** The item's own number, for the amount on the form: a second bowl doubles what is shown. */
  const known = (key: NutrientKey) =>
    entry[key] === null ? '' : String(twoDecimals((entry[key] / entry.servings) * count));
  const changed = nutrients.filter(({ key }) => (typed[key] ?? known(key)) !== known(key));
  useReportUnsaved(
    !saving && (changed.length > 0 || amount !== entry.servings || isJunk !== entry.isJunk),
  );

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (typeof amount === 'string') return setError(amount);
    const body: EntryEdit = {};
    if (amount !== entry.servings) body.servings = amount;
    if (isJunk !== entry.isJunk) body.isJunk = isJunk;
    for (const { key, label } of changed) {
      const value = parseAmount(typed[key]!);
      if (value === undefined) return setError(unreadableAmount(label));
      // The server keeps one serving; a number typed for the whole item is divided by the servings.
      body[key] = value === null ? null : twoDecimals(value / amount);
    }
    if (Object.keys(body).length === 0) return onClose();
    setError(null);
    setSaving(true);
    try {
      await onSave(body);
      onClose();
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
      aria-label={`Edit ${fullName(entry)}`}
      className="col-span-2 flex flex-col gap-3 rounded-md border p-3"
    >
      <ServingFields id={`item-${entry.id}`} {...{ servings, setServings, isJunk, setIsJunk }} />
      <p className="text-caption text-muted-foreground">
        Numbers for the whole item ({plural(count, 'serving')}). Calories you type replace the
        estimate.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {nutrients.map(({ key, label, unit }) => (
          <div key={key} className="flex flex-col gap-1">
            <Label htmlFor={`item-${entry.id}-${key}`}>{`${label} (${unit})`}</Label>
            <Input
              id={`item-${entry.id}-${key}`}
              inputMode="decimal"
              autoComplete="off"
              value={typed[key] ?? known(key)}
              onChange={(event) => setTyped({ ...typed, [key]: event.target.value })}
            />
          </div>
        ))}
      </div>
      <Notice notice={error ? { kind: 'error', text: error } : undefined} />
      <div className="flex gap-2">
        <BusyButton type="submit" busy={saving}>
          Save
        </BusyButton>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
