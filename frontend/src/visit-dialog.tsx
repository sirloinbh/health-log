import { type FormEvent, type ReactNode, useState } from 'react';

import { Button } from './components/ui/button';
import { Combobox } from './components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './components/ui/dialog';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { earliestDate, latestDate } from './daily-date';
import { type ApiRequest, useApiMutation } from './lib/query';
import { useNotice } from './lib/use-notice';
import { type Draft, draftOf, readDraft } from './visit-form';
import { type Visit, visitsPath } from './visit-text';
import { asRequest } from './writes';

/** Reads a typed value; one per field, so every input shares the same change handler shape. */
type OnText = (event: { target: { value: string } }) => void;
type DraftField = keyof Draft;

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

/** Clinics already used, to pick from. */
export type VisitChoices = { clinics: string[] };

/** The visit's fields: dates, clinic, reason and treatment. */
function VisitFields({
  draft,
  set,
  setValue,
  used,
}: {
  draft: Draft;
  set: (key: DraftField) => OnText;
  setValue: (key: DraftField, value: string) => void;
  used: VisitChoices;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id="visit-date" label="Visit date">
        <Input
          id="visit-date"
          type="date"
          min={earliestDate}
          max={latestDate}
          value={draft.date}
          onChange={set('date')}
        />
      </Field>
      <Field id="visit-next" label="Next appointment">
        <Input
          id="visit-next"
          type="date"
          min={draft.date || earliestDate}
          max={latestDate}
          value={draft.nextVisitOn}
          onChange={set('nextVisitOn')}
        />
      </Field>
      <Field id="visit-clinic" label="Clinic name">
        <Combobox
          id="visit-clinic"
          autoComplete="off"
          value={draft.clinic}
          onValueChange={(value) => setValue('clinic', value)}
          options={used.clinics}
          listLabel="Clinics already used"
        />
      </Field>
      <Field id="visit-reason" label="Reason">
        <Input id="visit-reason" autoComplete="off" value={draft.reason} onChange={set('reason')} />
      </Field>
      <div className="sm:col-span-2">
        <Field id="visit-treatment" label="Treatment">
          <Input
            id="visit-treatment"
            autoComplete="off"
            value={draft.treatment}
            onChange={set('treatment')}
          />
        </Field>
      </div>
    </div>
  );
}

/** Cancel and Save; both keep focus while a save is on its way (#98). */
function DialogActions({ saving, onCancel }: { saving: boolean; onCancel: () => void }) {
  return (
    <DialogFooter>
      <Button
        type="button"
        variant="outline"
        // Keeps focus while busy, like Save (#98).
        aria-disabled={saving || undefined}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        onClick={() => {
          if (!saving) onCancel();
        }}
      >
        Cancel
      </Button>
      <Button
        type="submit"
        // aria-disabled, not disabled: a disabled button drops keyboard focus to the page (#98).
        aria-disabled={saving || undefined}
        aria-busy={saving || undefined}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      >
        {saving ? 'Saving…' : 'Save'}
      </Button>
    </DialogFooter>
  );
}

/** Records a new clinic visit (`visit` null) or edits one, and saves it. */
export function VisitDialog({
  visit,
  date,
  used,
  onClose,
  onSaved,
}: {
  visit: Visit | null;
  date: string;
  used: VisitChoices;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(visit, date));
  const [saving, setSaving] = useState(false);
  const write = useApiMutation<unknown, ApiRequest>(asRequest);
  const { notice, error, clear } = useNotice();
  const set =
    (key: DraftField): OnText =>
    (event) =>
      setDraft((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // The button stays pressable while saving, and Enter in a field submits too (#98).
    if (saving) return;
    const body = readDraft(draft);
    if (typeof body === 'string') {
      error(body);
      return;
    }
    // Cleared first, so the same failure twice is announced again.
    clear();
    setSaving(true);
    try {
      const path = visit ? `${visitsPath}/${visit.id}` : visitsPath;
      await write.mutateAsync({ path, method: visit ? 'PUT' : 'POST', body });
      onSaved();
    } catch (cause) {
      error(cause);
      setSaving(false);
    }
  };

  return (
    // Closing during a save would not cancel it, and its late reply would close whatever opened next.
    <Dialog open onOpenChange={(open) => (open || saving ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{visit ? 'Edit clinic visit' : 'Record clinic visit'}</DialogTitle>
          <DialogDescription>Leave unknown values blank.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
          <VisitFields
            draft={draft}
            set={set}
            setValue={(key, value) => setDraft((current) => ({ ...current, [key]: value }))}
            used={used}
          />
          <Notice notice={notice} />
          <DialogActions saving={saving} onCancel={onClose} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
