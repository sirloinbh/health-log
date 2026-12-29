import { useState } from 'react';

import { Combobox } from './components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './components/ui/dialog';
import { Input } from './components/ui/input';
import { Notice } from './components/ui/notice';
import { earliestDate, latestDate } from './daily-date';
import { RecordDialogActions, RecordField } from './record-form';
import { useRecordSave } from './use-record-save';
import { type Draft, draftOf, readDraft } from './visit-form';
import { type Visit, visitsPath } from './visit-text';

/** Reads a typed value; one per field, so every input shares the same change handler shape. */
type OnText = (event: { target: { value: string } }) => void;
type DraftField = keyof Draft;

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
      <RecordField id="visit-date" label="Visit date">
        <Input
          id="visit-date"
          type="date"
          min={earliestDate}
          max={latestDate}
          value={draft.date}
          onChange={set('date')}
        />
      </RecordField>
      <RecordField id="visit-next" label="Next appointment">
        <Input
          id="visit-next"
          type="date"
          min={draft.date || earliestDate}
          max={latestDate}
          value={draft.nextVisitOn}
          onChange={set('nextVisitOn')}
        />
      </RecordField>
      <RecordField id="visit-clinic" label="Clinic name">
        <Combobox
          id="visit-clinic"
          autoComplete="off"
          value={draft.clinic}
          onValueChange={(value) => setValue('clinic', value)}
          options={used.clinics}
          listLabel="Clinics already used"
        />
      </RecordField>
      <RecordField id="visit-reason" label="Reason">
        <Input id="visit-reason" autoComplete="off" value={draft.reason} onChange={set('reason')} />
      </RecordField>
      <div className="sm:col-span-2">
        <RecordField id="visit-treatment" label="Treatment">
          <Input
            id="visit-treatment"
            autoComplete="off"
            value={draft.treatment}
            onChange={set('treatment')}
          />
        </RecordField>
      </div>
    </div>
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
  const { notice, saving, submit } = useRecordSave({
    read: () => readDraft(draft),
    path: visit ? `${visitsPath}/${visit.id}` : visitsPath,
    method: visit ? 'PUT' : 'POST',
    onSaved,
  });
  const set =
    (key: DraftField): OnText =>
    (event) =>
      setDraft((current) => ({ ...current, [key]: event.target.value }));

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
          <RecordDialogActions saving={saving} onClose={onClose} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
