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
import { type LabResult, labsPath, parseLabNumber } from './lab-text';
import { serviceToday } from './lib/format';
import { apiKey, useApiQuery } from './lib/query';
import { usedValues } from './lib/used-values';
import { RecordDialogActions, RecordField } from './record-form';
import { useRecordSave } from './use-record-save';
import { type Visit } from './visit-text';

type Draft = {
  date: string;
  name: string;
  value: string;
  unit: string;
  refLow: string;
  refHigh: string;
  note: string;
  /** '' for none. */
  visitId: string;
};

const draftOf = (item: LabResult | null): Draft => ({
  date: item?.date ?? serviceToday(),
  name: item?.name ?? '',
  value: item ? String(item.value) : '',
  unit: item?.unit ?? '',
  refLow: item?.refLow == null ? '' : String(item.refLow),
  refHigh: item?.refHigh == null ? '' : String(item.refHigh),
  note: item?.note ?? '',
  visitId: item?.visit ? String(item.visit.id) : '',
});

/** The request body, or the first reason it cannot be sent. */
function readDraft(draft: Draft) {
  if (!isValidDate(draft.date)) return 'Choose a test date';
  if (!inDailyRange(draft.date)) return `Test date: ${dailyRangeText}`;
  if (!draft.name.trim()) return 'Enter the test name';
  const long = (
    [
      ['Test name', draft.name, 100],
      ['Unit', draft.unit, 20],
      ['Note', draft.note, 500],
    ] as const
  ).find(([, value, max]) => charCount(value.trim()) > max);
  if (long) return `${long[0]} must be ${long[2]} characters or fewer`;
  const value = parseLabNumber(draft.value);
  if (value === null) return 'Enter the result';
  if (value === undefined)
    return 'Result: enter digits only, 0 or more, with a period for decimals (at most 4 decimals)';
  const refLow = parseLabNumber(draft.refLow);
  if (refLow === undefined) return 'Reference minimum: enter digits only (at most 4 decimals)';
  const refHigh = parseLabNumber(draft.refHigh);
  if (refHigh === undefined) return 'Reference maximum: enter digits only (at most 4 decimals)';
  if (refLow !== null && refHigh !== null && refLow > refHigh)
    return 'The reference minimum cannot be above the maximum';
  return {
    date: draft.date,
    name: draft.name,
    value,
    unit: draft.unit,
    refLow,
    refHigh,
    note: draft.note,
    visitId: draft.visitId ? Number(draft.visitId) : null,
  };
}

export function LabDialog({
  item,
  visits,
  units,
  onClose,
  onSaved,
}: {
  item: LabResult | null;
  visits: Visit[];
  /** Units already used, to pick from. */
  units: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(item));
  // The test names used before, so a repeat test is picked, not typed again.
  const names = useApiQuery<{ names: { name: string }[] }>(
    apiKey(labsPath, 'names'),
    `${labsPath}/names`,
  );
  const set = (key: keyof Draft) => (event: { target: { value: string } }) =>
    setDraft((current) => ({ ...current, [key]: event.target.value }));

  // The linked visit may be older than the recent ones offered.
  const options = visits.map((visit) => ({ id: visit.id, date: visit.date, clinic: visit.clinic }));
  if (item?.visit && !options.some((option) => option.id === item.visit!.id))
    options.unshift(item.visit);

  const { notice, saving, submit } = useRecordSave({
    read: () => readDraft(draft),
    path: item ? `${labsPath}/${item.id}` : labsPath,
    method: item ? 'PUT' : 'POST',
    onSaved,
  });

  return (
    // Closing during a save would not cancel it, and its late reply would close whatever opened next.
    <Dialog open onOpenChange={(open) => (open || saving ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{item ? 'Edit test result' : 'Add test result'}</DialogTitle>
          <DialogDescription>
            One value per result, for example total cholesterol. Leave the unit and the reference
            range blank if you do not know them.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <RecordField id="lab-date" label="Test date">
              <Input
                id="lab-date"
                type="date"
                min={earliestDate}
                max={latestDate}
                value={draft.date}
                onChange={set('date')}
              />
            </RecordField>
            <RecordField id="lab-name" label="Test name">
              <Combobox
                id="lab-name"
                autoComplete="off"
                value={draft.name}
                onValueChange={(name) => setDraft((current) => ({ ...current, name }))}
                options={usedValues(names.data?.names.map((entry) => entry.name) ?? [])}
                listLabel="Tests already recorded"
              />
            </RecordField>
            <RecordField id="lab-value" label="Result">
              <Input
                id="lab-value"
                inputMode="decimal"
                autoComplete="off"
                value={draft.value}
                onChange={set('value')}
              />
            </RecordField>
            <RecordField id="lab-unit" label="Unit">
              <Combobox
                id="lab-unit"
                autoComplete="off"
                value={draft.unit}
                onValueChange={(unit) => setDraft((current) => ({ ...current, unit }))}
                options={units}
                listLabel="Units already used"
              />
            </RecordField>
            <RecordField id="lab-low" label="Reference minimum">
              <Input
                id="lab-low"
                inputMode="decimal"
                autoComplete="off"
                value={draft.refLow}
                onChange={set('refLow')}
              />
            </RecordField>
            <RecordField id="lab-high" label="Reference maximum">
              <Input
                id="lab-high"
                inputMode="decimal"
                autoComplete="off"
                value={draft.refHigh}
                onChange={set('refHigh')}
              />
            </RecordField>
          </div>
          <RecordField id="lab-visit" label="Clinic visit">
            <NativeSelect id="lab-visit" value={draft.visitId} onChange={set('visitId')}>
              <option value="">Not linked</option>
              {options.map((option) => (
                <option key={option.id} value={String(option.id)}>
                  {[option.date, option.clinic].filter(Boolean).join(' ')}
                </option>
              ))}
            </NativeSelect>
          </RecordField>
          <RecordField id="lab-note" label="Note">
            <Textarea id="lab-note" value={draft.note} onChange={set('note')} />
          </RecordField>
          <Notice notice={notice} />
          <RecordDialogActions saving={saving} onClose={onClose} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
