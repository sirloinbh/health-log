import { useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { toast } from './components/ui/sonner';
import { type IntakeDay, type IntakeKind } from './intake-text';
import { apiKey, useApiQuery } from './lib/query';
import { putAnswer, refreshAfter, useApiWrite, useReadAfterWrites } from './lib/query-writes';
import { errorText } from './lib/use-notice';

const pathOf = (date: string) => `/api/intake/${date}`;
const keyOf = (date: string) => apiKey(pathOf(date));

/** One day's caffeine counters. */
export function useIntakeDay(date: string) {
  const client = useQueryClient();
  // A tap from before leaving this day may still be on its way; read after it lands.
  const ready = useReadAfterWrites(pathOf(date));
  const query = useApiQuery<IntakeDay>(keyOf(date), pathOf(date), { enabled: ready });
  const day = ready ? query.data : undefined;
  // Each answer is the day as the server now holds it, and goes straight into the cache, even after the card is gone.
  // Taps run in order, so the last answer is the newest day (#540).
  const answers = useRef(0);
  const write = useApiWrite<IntakeDay>(keyOf(date), {
    inOrder: true,
    onSuccess: (answer) => {
      answers.current += 1;
      putAnswer<IntakeDay>(client, keyOf(date), answer);
    },
    onError: (error) => {
      toast.error(errorText(error));
      // Only the answer may be lost, so show what the server holds, here and in the report.
      void client.invalidateQueries({ queryKey: keyOf(date) });
      refreshAfter(client, pathOf(date));
    },
  });

  const change = (kind: IntakeKind, direction: 'add' | 'remove') =>
    write.mutate(
      direction === 'add'
        ? {
            path: pathOf(date),
            method: 'POST',
            body: { kind },
            // A tap repeats the failed one only while the card shows the same count and nothing was saved since.
            attempt: `${answers.current} ${day?.kinds[kind].count}`,
          }
        : { path: `${pathOf(date)}/${kind}`, method: 'DELETE' },
    );

  return { query, day, change };
}
