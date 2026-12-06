import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { BackupSection } from './components/backup-section/backup-section';
import { Card, CardContent } from './components/ui/card';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';

/** What the person types before a restore replaces every record (#429). */
export const restorePhrase = 'RESTORE';

/** The reason the server gave, or a fallback from the status. */
async function failureText(response: Response) {
  if (response.status === 401) return 'Your sign-in has ended. Reload the page and sign in again.';
  if (response.status === 413) return 'The backup file is too large to restore';
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === 'string' && body.error) return body.error;
  } catch {
    // Not JSON: the fallback below is enough.
  }
  return 'The server could not handle the backup';
}

async function send(path: string, init?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(path, { credentials: 'same-origin', ...init });
  } catch {
    throw new Error('Cannot reach the server');
  }
  if (!response.ok) throw new Error(await failureText(response));
  return response;
}

/** Reads the file and checks it is JSON before anything is sent, so a wrong file gets a clear message. */
async function readBackup(file: File) {
  const text = await file.text();
  try {
    JSON.parse(text);
  } catch {
    throw new Error('The file is not a JSON backup');
  }
  return text;
}

/** Download one JSON backup of every record, or replace every record from such a file. */
export function BackupCard() {
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState('');
  // The confirmation reads the latest text when the button is pressed, not the text of the render that made the dialog.
  const typedRef = useRef('');
  typedRef.current = typed;

  const exportData = async () => (await send('/api/backup')).text();

  const importFile = async (file: File) => {
    if (typedRef.current.trim() !== restorePhrase) {
      throw new Error(`Type ${restorePhrase} to confirm. Nothing was changed.`);
    }
    const body = await readBackup(file);
    await send('/api/backup/restore', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    setTyped('');
    // Every screen shows records that were just replaced.
    await queryClient.invalidateQueries();
  };

  return (
    <Card>
      <CardContent className="pt-6">
        <BackupSection
          title="Backup and restore"
          description="Download every record (meals, body, checks, clinic visits, medicines, lab results, goals and more) as one JSON file, or restore from such a file."
          fileName={`health-log-backup-${new Date().toISOString().slice(0, 10)}.json`}
          onExport={exportData}
          onImport={importFile}
          confirmTitle="Replace all records with this backup?"
          confirmDescription={
            <span className="flex flex-col gap-3">
              <span>
                Every record now stored is deleted and replaced by the file. This cannot be undone.
              </span>
              <Label htmlFor="backup-confirm" className="flex flex-col gap-1">
                {`Type ${restorePhrase} to confirm`}
                <Input
                  id="backup-confirm"
                  value={typed}
                  autoComplete="off"
                  onChange={(event) => setTyped(event.target.value)}
                />
              </Label>
            </span>
          }
          confirmLabel="Restore"
          importLabel="Restore from a file"
          exportLabel="Download backup"
          importedText="Backup restored."
        />
      </CardContent>
    </Card>
  );
}
