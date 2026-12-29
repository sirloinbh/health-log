import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';

import { BusyButton } from './components/busy-button/busy-button';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { SkeletonText } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { Textarea } from './components/ui/textarea';
import { RequestError } from './lib/api';
import { DeleteIcon, EditIcon } from './lib/icons';
import { apiKey, useApiQuery } from './lib/query';
import { putAnswer, useApiWrite, useReadAfterWrites } from './lib/query-writes';
import { createRetryKeys } from './lib/retry-keys';
import { errorText } from './lib/use-notice';
import {
  maxSymptomNote,
  noteProblem,
  type SymptomDay,
  type SymptomNote,
  symptomsPath,
} from './symptom-text';
import { useReportUnsaved } from './unsaved-forms';

/** One note with its edit form. A failed save keeps the form and the focus, and says why next to the field. */
function NoteRow({
  note,
  busy,
  onSave,
  onDelete,
}: {
  note: SymptomNote;
  busy: boolean;
  onSave: (text: string) => Promise<void>;
  onDelete: () => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.note);
  const [error, setError] = useState<string | null>(null);
  useReportUnsaved(editing && !busy && text.trim() !== note.note);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const problem = noteProblem(text);
    if (problem) return setError(problem);
    setError(null);
    try {
      await onSave(text.trim());
      setEditing(false);
    } catch (cause) {
      setError(errorText(cause));
    }
  };

  return (
    <li className="flex flex-col gap-2 py-2 first:pt-0 last:pb-0">
      <div className="grid grid-cols-[1fr_auto] items-start gap-x-3">
        <span className="wrap-anywhere whitespace-pre-wrap">{note.note}</span>
        <div className="flex items-center">
          <Button
            variant="ghost"
            size="icon"
            disabled={busy}
            aria-label={`Edit note: ${note.note}`}
            aria-expanded={editing}
            onClick={() => {
              setText(note.note);
              setError(null);
              setEditing((open) => !open);
            }}
          >
            <EditIcon aria-hidden />
          </Button>
          <ConfirmDialog
            title="Delete this note?"
            description={<span className="wrap-anywhere">{`'${note.note}' will be deleted.`}</span>}
            onConfirm={onDelete}
            trigger={
              <Button
                variant="ghost"
                size="icon"
                disabled={busy}
                aria-label={`Delete note: ${note.note}`}
              >
                <DeleteIcon aria-hidden />
              </Button>
            }
          />
        </div>
      </div>
      {editing ? (
        <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-2">
          <Label htmlFor={`symptom-edit-${note.id}`}>Edit symptom</Label>
          <Textarea
            id={`symptom-edit-${note.id}`}
            limit={maxSymptomNote}
            // Read-only, not disabled: a disabled field drops the focus of someone who pressed a key in it.
            readOnly={busy}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <Notice notice={error ? { kind: 'error', text: error } : undefined} />
          <div className="flex gap-2">
            <BusyButton type="submit" busy={busy}>
              Save
            </BusyButton>
            <Button type="button" variant="outline" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
    </li>
  );
}

// The daily page gives this a key per date, so nothing here outlives the day it was loaded for.
export function SymptomsCard({ date }: { date: string }) {
  const client = useQueryClient();
  const path = symptomsPath(date);
  const key = apiKey(path);
  // A save from before leaving this day may still be on its way; read after it lands (#71).
  const ready = useReadAfterWrites(path);
  const query = useApiQuery<SymptomDay>(key, path, { enabled: ready });
  const day = ready ? query.data : undefined;
  const write = useApiWrite<SymptomDay>(key, {
    onSuccess: (answer) => putAnswer<SymptomDay>(client, key, answer),
  });
  const busy = write.isPending;
  const live = useRef(true);
  const [typed, setTyped] = useState('');
  // The same note sent again after a failure keeps its key, so a lost answer does not store it twice (#538).
  const [retryKeys] = useState(() => createRetryKeys());
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  useReportUnsaved(!busy && typed.trim() !== '');

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const problem = noteProblem(typed);
    if (problem) return setError(problem);
    setError(null);
    const sent = typed;
    try {
      const body = { note: sent.trim() };
      const headers = { 'Idempotency-Key': retryKeys.keyFor(JSON.stringify([path, body])) };
      await write.mutateAsync({ path, method: 'POST', body, headers });
      retryKeys.answered();
      toast.success('Symptom noted');
      if (!live.current) return;
      // Anything typed while waiting is the next note, not this one.
      setTyped((current) => (current === sent ? '' : current));
      field.current?.focus();
    } catch (cause) {
      if (live.current) setError(errorText(cause));
    }
  };

  const save = async (id: number, note: string) => {
    await write.mutateAsync({ path: `${path}/${id}`, method: 'PUT', body: { note } });
    toast.success('Note saved');
  };

  const remove = async (id: number) => {
    try {
      await write.mutateAsync({ path: `${path}/${id}`, method: 'DELETE' });
    } catch (cause) {
      // Already gone counts as deleted; the list is read again so it matches the server.
      if (!(cause instanceof RequestError && cause.status === 404)) {
        toast.error(errorText(cause));
        throw cause;
      }
      await query.refetch({ cancelRefetch: false });
    }
    toast.success('Deleted');
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle asHeading="h2">Symptoms</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {query.isError && !day ? (
          <>
            <Notice notice={{ kind: 'error', text: errorText(query.error) }} />
            <Button
              variant="outline"
              className="self-start"
              onClick={() => void query.refetch({ cancelRefetch: false })}
            >
              Try again
            </Button>
          </>
        ) : null}
        {!query.isError && !day ? (
          <div role="status" aria-busy="true" aria-label="Loading symptoms">
            <SkeletonText lines={2} />
          </div>
        ) : null}
        {day && day.notes.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">No symptoms noted for this day.</p>
        ) : null}
        {day?.notes.length ? (
          <ul aria-label="Symptom notes" className="flex flex-col divide-y">
            {day.notes.map((note) => (
              <NoteRow
                key={note.id}
                note={note}
                busy={busy}
                onSave={(text) => save(note.id, text)}
                onDelete={() => remove(note.id)}
              />
            ))}
          </ul>
        ) : null}
        <form onSubmit={(event) => void add(event)} noValidate className="flex flex-col gap-2">
          <Label htmlFor="symptom-note">Add a pain or symptom</Label>
          <Textarea
            id="symptom-note"
            ref={field}
            limit={maxSymptomNote}
            readOnly={busy}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <Notice notice={error ? { kind: 'error', text: error } : undefined} />
          <BusyButton type="submit" className="self-start" busy={busy}>
            Add
          </BusyButton>
        </form>
      </CardContent>
    </Card>
  );
}
