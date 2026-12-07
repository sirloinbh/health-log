import { useState } from 'react';

import { charCount } from './check-text';
import { Combobox } from './components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './components/ui/dialog';
import { Input } from './components/ui/input';
import { NativeSelect } from './components/ui/native-select';
import { Notice } from './components/ui/notice';
import { Textarea } from './components/ui/textarea';
import { dailyRangeText, earliestDate, inDailyRange, isValidDate, latestDate } from './daily-date';
import { type Medication, medicationsPath } from './med-text';
import { RecordDialogActions, RecordField } from './record-form';
import { useRecordSave } from './use-record-save';
import { type Visit } from './visit-text';

type Draft = {
  name: string;
  dose: string;
  directions: string;
  startOn: string;
  endOn: string;
  note: string;
  /** '' for none. */
  visitId: string;
};

const draftOf = (item: Medication | null, start: { date: string; visitId: string }): Draft => ({
  name: item?.name ?? '',
  dose: item?.dose ?? '',
  directions: item?.directions ?? '',
  startOn: item?.startOn ?? start.date,
  endOn: item?.endOn ?? '',
  note: item?.note ?? '',
  visitId: item ? (item.visit ? String(item.visit.id) : '') : start.visitId,
});

/** The request body, or the first reason it cannot be sent. */
function readDraft(draft: Draft) {
  if (!draft.name.trim()) return 'Enter the medication name';
  const long = (
    [
      ['Medication name', draft.name, 100],
      ['Dose', draft.dose, 50],
      ['Directions', draft.directions, 100],
      ['Note', draft.note, 500],
    ] as const
  ).find(([, value, max]) => charCount(value.trim()) > max);
  if (long) return `${long[0]} must be ${long[2]} characters or fewer`;
  if (!isValidDate(draft.startOn)) return 'Choose a start date';
  // The daily page opens only these days (#50).
  if (!inDailyRange(draft.startOn)) return `Start date: ${dailyRangeText}`;
  if (draft.endOn && !isValidDate(draft.endOn)) return 'The end date is not valid';
  if (draft.endOn && !inDailyRange(draft.endOn)) return `End date: ${dailyRangeText}`;
  if (draft.endOn && draft.endOn < draft.startOn)
    return 'The end date cannot be before the start date';
  return {
    name: draft.name,
    dose: draft.dose,
    directions: draft.directions,
    startOn: draft.startOn,
    endOn: draft.endOn || null,
    note: draft.note,
    visitId: draft.visitId ? Number(draft.visitId) : null,
  };
}

/** Where a new medicine starts. */
export type Start = { date: string; visitId: string; visitDate?: string | undefined };

export function MedicationDialog({
  item,
  start,
  visits,
  used,
  onClose,
  onSaved,
}: {
  item: Medication | null;
  start: Start;
  visits: Visit[];
  /** Names, doses and directions already used, to pick from. */
  used: { names: string[]; doses: string[]; directions: string[] };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(item, start));
  const set = (key: keyof Draft) => (event: { target: { value: string } }) =>
    setDraft((current) => ({ ...current, [key]: event.target.value }));

  // The linked visit may be older than the recent ones offered, or already deleted.
  const linked = item?.visit ?? null;
  const options = [
    ...visits.map((visit) => ({ id: visit.id, date: visit.date, clinic: visit.clinic })),
  ];
  if (linked && !options.some((option) => option.id === linked.id)) options.unshift(linked);
  if (draft.visitId && !options.some((option) => String(option.id) === draft.visitId)) {
    // Its date is known only when the visit's own link gave it.
    options.unshift({
      id: Number(draft.visitId),
      date: start.visitDate ?? '',
      clinic: 'Selected visit',
    });
  }

  const { notice, saving, submit } = useRecordSave({
    read: () => readDraft(draft),
    path: item ? `${medicationsPath}/${item.id}` : medicationsPath,
    method: item ? 'PUT' : 'POST',
    onSaved,
  });

  return (
    // Closing during a save would not cancel it, and its late reply would close whatever opened next.
    <Dialog open onOpenChange={(open) => (open || saving ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{item ? 'Edit medication record' : 'Add medication'}</DialogTitle>
          <DialogDescription>
            Leave the end date blank to count it as a medication you still take. Leave unknown
            values blank.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
          <RecordField id="med-name" label="Medication name">
            <Combobox
              id="med-name"
              autoComplete="off"
              value={draft.name}
              onValueChange={(name) => setDraft((current) => ({ ...current, name }))}
              options={used.names}
              listLabel="Medicines already recorded"
            />
          </RecordField>
          <div className="grid gap-4 sm:grid-cols-2">
            <RecordField id="med-dose" label="Dose">
              <Combobox
                id="med-dose"
                autoComplete="off"
                value={draft.dose}
                onValueChange={(dose) => setDraft((current) => ({ ...current, dose }))}
                options={used.doses}
                listLabel="Doses already used"
              />
            </RecordField>
            <RecordField id="med-directions" label="Directions">
              <Combobox
                id="med-directions"
                autoComplete="off"
                value={draft.directions}
                onValueChange={(directions) => setDraft((current) => ({ ...current, directions }))}
                options={used.directions}
                listLabel="Directions already used"
              />
            </RecordField>
            <RecordField id="med-start" label="Start date">
              <Input
                id="med-start"
                type="date"
                min={earliestDate}
                max={latestDate}
                value={draft.startOn}
                onChange={set('startOn')}
              />
            </RecordField>
            <RecordField id="med-end" label="End date">
              <Input
                id="med-end"
                type="date"
                min={draft.startOn || earliestDate}
                max={latestDate}
                value={draft.endOn}
                onChange={set('endOn')}
              />
            </RecordField>
          </div>
          <RecordField id="med-visit" label="Prescribing clinic visit">
            <NativeSelect id="med-visit" value={draft.visitId} onChange={set('visitId')}>
              <option value="">Not linked (bought without a prescription)</option>
              {options.map((option) => (
                <option key={option.id} value={String(option.id)}>
                  {[option.date, option.clinic].filter(Boolean).join(' ')}
                </option>
              ))}
            </NativeSelect>
          </RecordField>
          <RecordField id="med-note" label="Note">
            <Textarea id="med-note" value={draft.note} onChange={set('note')} />
          </RecordField>
          <Notice notice={notice} />
          <RecordDialogActions saving={saving} onClose={onClose} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
