import { type FormEvent, useState } from 'react';

import { apiKey } from './lib/query';
import { useApiWrite } from './lib/query-writes';
import { useNotice } from './lib/use-notice';

/**
 * Saves one record from a dialog form. `read` returns the request body or the first reason it cannot be
 * sent. Enter in a field submits too, while a save may already be on its way (#98), so a second submit
 * is ignored until the first one ends. `onSaved` runs after a successful save.
 */
export function useRecordSave({
  read,
  path,
  method,
  onSaved,
}: {
  read: () => object | string;
  path: string;
  method: 'POST' | 'PUT';
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const write = useApiWrite<unknown>(apiKey(path));
  const { notice, error, clear } = useNotice();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const body = read();
    if (typeof body === 'string') {
      error(body);
      return;
    }
    // Cleared first, so the same failure twice is announced again.
    clear();
    setSaving(true);
    try {
      await write.mutateAsync({ path, method, body });
      onSaved();
    } catch (cause) {
      error(cause);
      setSaving(false);
    }
  };

  return { notice, saving, submit };
}
