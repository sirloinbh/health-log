import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';

import {
  answerText,
  charCount,
  type CheckDay,
  type CheckSummary,
  type DayCheck,
  dietChoices,
  type DietLevel,
  dietSummaryText,
  dietText,
  notRated,
  questions,
  rateText,
  scores,
  scoreText,
  scoreValues,
  sleepChoices,
  type SleepLevel,
  sleepSummaryText,
  sleepText,
  unchecked,
  waterChoices,
  type WaterLevel,
  waterSummaryText,
  waterText,
} from './check-text';
import { BusyButton } from './components/busy-button/busy-button';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { SkeletonText } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { Spinner } from './components/ui/spinner';
import { spanText } from './habit-text';
import { RequestError } from './lib/api';
import { apiKey, useApiQuery } from './lib/query';
import { putAnswer, useApiWrite, useReadAfterWrites } from './lib/query-writes';
import { errorText, type NoticeValue, useNotice } from './lib/use-notice';
import { formChanged, useReportUnsaved } from './unsaved-forms';

const pathOf = (date: string) => `/api/checks/${date}`;
const keyOf = (date: string) => apiKey(pathOf(date));
const maxMemo = 200;

/** The day's judgments in three levels, one group each. */
const levelQuestions = [
  { key: 'dietLevel', question: 'How was your diet?', choices: dietChoices },
  { key: 'waterLevel', question: 'How was your water?', choices: waterChoices },
  { key: 'sleepLevel', question: 'How was your sleep?', choices: sleepChoices },
] as const;

type Form = {
  dietLevel: DietLevel | null;
  waterLevel: WaterLevel | null;
  smoked: boolean | null;
  drank: boolean | null;
  muchSugar: boolean | null;
  sleepLevel: SleepLevel | null;
  mood: number | null;
  energy: number | null;
  stress: number | null;
  memo: string;
};

function CheckForm({
  date,
  record,
  onSaved,
  onCancel,
}: {
  date: string;
  record: DayCheck | null;
  onSaved: (day: CheckDay) => void;
  onCancel?: (() => void) | undefined;
}) {
  const [initial] = useState<Form>(() => ({
    dietLevel: record?.dietLevel ?? null,
    waterLevel: record?.waterLevel ?? null,
    smoked: record?.smoked ?? null,
    drank: record?.drank ?? null,
    muchSugar: record?.muchSugar ?? null,
    sleepLevel: record?.sleepLevel ?? null,
    mood: record?.mood ?? null,
    energy: record?.energy ?? null,
    stress: record?.stress ?? null,
    memo: record?.memo ?? '',
  }));
  const [form, setForm] = useState(initial);
  const client = useQueryClient();
  // The answer is the whole day with its new rates; it goes into the cache even after the card is gone.
  const save = useApiWrite<CheckDay>(keyOf(date), {
    onSuccess: (saved) => putAnswer(client, keyOf(date), saved),
  });
  const saving = save.isPending;
  useReportUnsaved(!saving && formChanged(form, initial));
  const { notice, error, clear } = useNotice();
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // The save button stays pressable while saving (#126), and Enter in a field submits too.
    if (saving) return;
    const memo = form.memo.trim() || null;
    const { dietLevel, waterLevel, smoked, drank, muchSugar, sleepLevel, mood, energy, stress } =
      form;
    if (
      [dietLevel, waterLevel, smoked, drank, muchSugar, sleepLevel, mood, energy, stress].every(
        (value) => value === null,
      ) &&
      memo === null
    ) {
      error('Enter at least one check, score or note');
      return;
    }
    if (memo && charCount(memo) > maxMemo) {
      error(`The note must be ${maxMemo} characters or fewer`);
      return;
    }
    // A repeated failure then appears anew and is announced again (as in #98).
    clear();
    try {
      onSaved(
        await save.mutateAsync({
          path: pathOf(date),
          method: 'PUT',
          body: {
            dietLevel,
            waterLevel,
            smoked,
            drank,
            muchSugar,
            sleepLevel,
            mood,
            energy,
            stress,
            memo,
          },
        }),
      );
    } catch (cause) {
      // Moving to another day removes this form, and the check still was not saved.
      if (!mounted.current) {
        toast.error(`Could not save the daily check for ${date}: ${errorText(cause)}`);
        return;
      }
      error(cause);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      {levelQuestions.map(({ key, question, choices }) => (
        <div key={key} className="flex flex-col gap-2">
          <p id={`check-${key}`} className="text-body-sm font-medium">
            {question}
          </p>
          <div role="group" aria-labelledby={`check-${key}`} className="flex flex-wrap gap-2">
            {[{ value: null, label: unchecked }, ...choices].map(({ value, label }) => (
              <Button
                key={label}
                type="button"
                size="sm"
                variant={form[key] === value ? 'default' : 'outline'}
                aria-pressed={form[key] === value}
                disabled={saving}
                onClick={() => setForm((current) => ({ ...current, [key]: value }))}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      ))}
      {questions.map(({ key, question, yes, no }) => (
        <div key={key} className="flex flex-col gap-2">
          <p id={`check-${key}`} className="text-body-sm font-medium">
            {question}
          </p>
          <div role="group" aria-labelledby={`check-${key}`} className="flex flex-wrap gap-2">
            {[
              { value: null, label: unchecked },
              { value: true, label: yes },
              { value: false, label: no },
            ].map(({ value, label }) => (
              <Button
                key={label}
                type="button"
                size="sm"
                variant={form[key] === value ? 'default' : 'outline'}
                aria-pressed={form[key] === value}
                // A change after Save would not be in the save already on its way.
                disabled={saving}
                onClick={() => setForm((current) => ({ ...current, [key]: value }))}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      ))}
      {scores.map(({ key, question, low, high }) => (
        <div key={key} className="flex flex-col gap-2">
          <p id={`check-${key}`} className="text-body-sm font-medium">
            {question}
          </p>
          <div role="group" aria-labelledby={`check-${key}`} className="flex flex-wrap gap-2">
            {[null, ...scoreValues].map((value) => {
              const label = value === null ? notRated : String(value);
              return (
                <Button
                  key={label}
                  type="button"
                  size="sm"
                  variant={form[key] === value ? 'default' : 'outline'}
                  aria-pressed={form[key] === value}
                  aria-label={
                    value === null
                      ? notRated
                      : `${value} of 5${value === 1 ? `, ${low}` : value === 5 ? `, ${high}` : ''}`
                  }
                  disabled={saving}
                  onClick={() => setForm((current) => ({ ...current, [key]: value }))}
                >
                  {label}
                </Button>
              );
            })}
          </div>
        </div>
      ))}
      <div className="flex flex-col gap-2">
        <Label htmlFor="check-memo">Note</Label>
        <Input
          id="check-memo"
          autoComplete="off"
          // No maxLength: it counts UTF-16 units and would stop at 100 emoji, half of what is allowed.
          // Read-only, not disabled: a disabled field drops the focus of someone who pressed Enter in it.
          readOnly={saving}
          value={form.memo}
          onChange={(event) => setForm((current) => ({ ...current, memo: event.target.value }))}
        />
      </div>
      <Notice notice={notice} />
      <div className="flex flex-wrap gap-2">
        <BusyButton type="submit" busy={saving} aria-busy={saving || undefined}>
          {saving ? <Spinner size="sm" label="Saving" /> : null}
          Save
        </BusyButton>
        {onCancel ? (
          <BusyButton type="button" variant="outline" busy={saving} onClick={onCancel}>
            Cancel
          </BusyButton>
        ) : null}
      </div>
    </form>
  );
}

function CheckView({
  record,
  onEdit,
  onDelete,
}: {
  record: DayCheck;
  onEdit: () => void;
  onDelete: () => Promise<unknown>;
}) {
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-1 gap-4 text-body-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Diet</dt>
          <dd>{dietText(record.dietLevel)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Water</dt>
          <dd>{waterText(record.waterLevel)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Sleep</dt>
          <dd>{sleepText(record.sleepLevel)}</dd>
        </div>
        {questions.map(({ key, title, yes, no }) => (
          <div key={key}>
            <dt className="text-muted-foreground">{title}</dt>
            <dd>{answerText(record[key], yes, no)}</dd>
          </div>
        ))}
        {scores.map(({ key, title }) => (
          <div key={key}>
            <dt className="text-muted-foreground">{title}</dt>
            <dd>{scoreText(record[key])}</dd>
          </div>
        ))}
        {record.memo ? (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Note</dt>
            <dd className="break-words">{record.memo}</dd>
          </div>
        ) : null}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onEdit}>
          Edit
        </Button>
        <ConfirmDialog
          title="Delete this daily check?"
          description="This cannot be undone."
          onConfirm={onDelete}
          trigger={
            <Button variant="outline" size="sm">
              Delete
            </Button>
          }
        />
      </div>
    </div>
  );
}

function PeriodRates({ title, summary }: { title: string; summary: CheckSummary }) {
  return (
    <section aria-label={title} className="flex flex-col gap-1 text-body-sm">
      <p className="font-medium">
        {title} <span className="font-normal text-muted-foreground">{spanText(summary)}</span>
      </p>
      <p className="break-keep">Diet: {dietSummaryText(summary.diet)}</p>
      <p className="break-keep">Water: {waterSummaryText(summary.water)}</p>
      <p className="break-keep">Sleep: {sleepSummaryText(summary.sleep)}</p>
      <p className="break-keep">Smoked: {rateText(summary.smoked, 'Smoked')}</p>
      <p className="break-keep">Alcohol: {rateText(summary.drank, 'Drank')}</p>
      <p className="break-keep">Sugar: {rateText(summary.sugar, 'Lots of sugar')}</p>
    </section>
  );
}

// The daily page gives this a key per date, so nothing here outlives the day it was loaded for.
export function ChecksCard({ date }: { date: string }) {
  const [editing, setEditing] = useState(false);
  const [moveFocus, setMoveFocus] = useState(0);
  const heading = useRef<HTMLDivElement>(null);
  const client = useQueryClient();
  const remover = useApiWrite<unknown>(keyOf(date));
  // A save from before leaving this day may still be on its way; read after it lands.
  const ready = useReadAfterWrites(pathOf(date));
  const query = useApiQuery<CheckDay>(keyOf(date), pathOf(date), { enabled: ready });
  const day = ready ? query.data : undefined;
  // A failed read with nothing to show; a failed refresh keeps the day on screen.
  const notice: NoticeValue | undefined =
    query.isError && day === undefined
      ? { kind: 'error', text: errorText(query.error) }
      : undefined;
  // One read at a time: pressing again while it is on its way does not start another.
  const load = () => void query.refetch({ cancelRefetch: false });

  // The button that was pressed is gone by now, and a closing dialog restores focus on a timer first.
  useEffect(() => {
    if (!moveFocus) return;
    const timer = setTimeout(() => heading.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [moveFocus]);

  const finish = () => {
    setEditing(false);
    setMoveFocus((count) => count + 1);
  };

  const remove = async () => {
    try {
      await remover.mutateAsync({ path: pathOf(date), method: 'DELETE' });
    } catch (cause) {
      // Already gone counts as deleted; anything else keeps the dialog open with the reason.
      if (!(cause instanceof RequestError && cause.status === 404)) {
        toast.error(errorText(cause));
        throw cause;
      }
    }
    toast.success('Deleted');
    setEditing(false);
    setMoveFocus((count) => count + 1);
    // The rates changed too; until they arrive the old ones would be wrong.
    void client.resetQueries({ queryKey: keyOf(date) });
  };

  const record = day?.record;

  return (
    <Card>
      <CardHeader>
        <div ref={heading} tabIndex={-1} className="outline-none">
          <CardTitle asHeading="h2">Daily check</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Notice notice={notice} />
        {notice && day === undefined ? (
          <Button
            variant="outline"
            className="self-start"
            onClick={() => {
              load();
              // Trying again removes this button, which would drop keyboard focus to the page.
              setMoveFocus((count) => count + 1);
            }}
          >
            Try again
          </Button>
        ) : null}
        {!notice && day === undefined ? (
          <div role="status" aria-busy="true" aria-label="Loading daily check">
            <SkeletonText lines={2} />
          </div>
        ) : null}
        {day && (record === null || editing) ? (
          <CheckForm
            date={date}
            record={record ?? null}
            onSaved={() => {
              toast.success('Saved');
              finish();
            }}
            onCancel={record ? finish : undefined}
          />
        ) : null}
        {record && !editing ? (
          <CheckView
            record={record}
            onEdit={() => {
              setEditing(true);
              setMoveFocus((count) => count + 1);
            }}
            onDelete={remove}
          />
        ) : null}
        {day ? (
          <div className="flex flex-col gap-3 border-t pt-4">
            <PeriodRates title="This week" summary={day.week} />
            <PeriodRates title="This month" summary={day.month} />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
