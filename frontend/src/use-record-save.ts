import { type FormEvent, useState } from 'react';

import { apiKey } from './lib/query';
import { useApiWrite } from './lib/query-writes';
import { createRetryKeys } from './lib/retry-keys';
import { useNotice } from './lib/use-notice';

/**
 * Saves one record from a dialog form. `read` returns the request body or the first reason it cannot be
 * sent. Enter in a field submits too, while a save may already be on its way (#98), so a second submit
 * is ignored until the first one ends. `onSaved` runs after a successful save. A new record is sent with an
 * Idempotency-Key that stays the same until it is saved: a failure may only be a lost answer, and pressing Save
 * again must not store the record twice (#538).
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
  const [retryKeys] = useState(() => createRetryKeys());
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
      const headers =
        method === 'POST'
          ? { 'Idempotency-Key': retryKeys.keyFor(JSON.stringify([path, body])) }
          : undefined;
      await write.mutateAsync({ path, method, body, ...(headers ? { headers } : {}) });
      retryKeys.answered();
      onSaved();
    } catch (cause) {
      error(cause);
      setSaving(false);
    }
  };

  return { notice, saving, submit };
}
