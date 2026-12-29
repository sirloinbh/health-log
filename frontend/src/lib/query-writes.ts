// App-owned write helpers on top of the managed lib/query (#428). Every write carries a mutationKey, the key of the
// path it changes, so a card learns that a write is on its way from React Query's own bookkeeping (useIsMutating)
// instead of a tracker of its own. A write also names the other cards' keys it changes, by its own path.
import {
  type QueryClient,
  type QueryKey,
  useIsMutating,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useState } from 'react';

import { addDays, weekDays } from '../components/period-nav/periods';
import { RequestError, requestJson } from './api';
import { apiKey, type ApiRequest } from './query';
import { createRetryKeys } from './retry-keys';

const goalsDays = '/api/goals/days';
const keyPath = (key: QueryKey | undefined) => (typeof key?.[0] === 'string' ? key[0] : undefined);

/**
 * The goals-day keys a write to `path` changes: a day's meals judge that day, a day's check judges every day of its
 * Monday-to-Sunday week (sober days), and the goals judge them all. Other writes change no goal result.
 */
function goalKeysChangedBy(path: string): QueryKey[] {
  const meals = /^\/api\/meals\/(\d{4}-\d{2}-\d{2})/.exec(path)?.[1];
  if (meals) return [apiKey(goalsDays, meals)];
  const check = /^\/api\/checks\/(\d{4}-\d{2}-\d{2})/.exec(path)?.[1];
  if (check) {
    const sinceMonday = (new Date(`${check}T00:00:00Z`).getUTCDay() + 6) % 7;
    return weekDays(addDays(check, -sinceMonday)).map((day) => apiKey(goalsDays, day));
  }
  if (path.startsWith('/api/goals')) return [apiKey(goalsDays)];
  return [];
}

/** Marks the goal results a successful write to `path` changes as old; the cards on screen read them again. */
export function refreshGoalsAfter(client: QueryClient, path: string) {
  for (const queryKey of goalKeysChangedBy(path)) void client.invalidateQueries({ queryKey });
}

/**
 * A write whose variables are its request. `writes` is the key of what it changes (`apiKey(path)`); it becomes the
 * mutationKey. After it succeeds, `invalidate` keys are read again and the write stays pending until they are (reads
 * on their way are cancelled first, so none answers with data from before the write), and the goal results it
 * changes are marked old without waiting for them.
 *
 * A POST adds a record, so it carries an Idempotency-Key (#196, #538): a failure may only be a lost answer, and sending
 * the same request again must not store it twice. The key stays until that request succeeds or another one is sent; a
 * refused request stored nothing under it and simply runs again. Routes that do not use the key ignore it.
 */
export function useApiWrite<TData = unknown>(
  writes: QueryKey,
  options: {
    invalidate?: readonly QueryKey[];
    onSuccess?: (data: TData) => void;
    onError?: (error: RequestError) => void;
  } = {},
) {
  const client = useQueryClient();
  const [retryKeys] = useState(() => createRetryKeys());
  return useMutation<TData, RequestError, Omit<ApiRequest, 'headers'>>({
    mutationKey: writes,
    mutationFn: async ({ path, method = 'POST', body }) => {
      if (method !== 'POST') return requestJson<TData>(path, { method, body });
      const key = retryKeys.keyFor(JSON.stringify([path, body]));
      const data = await requestJson<TData>(path, {
        method,
        body,
        headers: { 'Idempotency-Key': key },
      });
      retryKeys.answered();
      return data;
    },
    onError: (error) => options.onError?.(error),
    onSuccess: async (data, request) => {
      await Promise.all(
        (options.invalidate ?? []).map(async (queryKey) => {
          await client.cancelQueries({ queryKey });
          await client.invalidateQueries({ queryKey });
        }),
      );
      options.onSuccess?.(data);
      refreshGoalsAfter(client, request.path);
    },
  });
}

/**
 * Whether a card may read yet. Each day's cards mount anew, so a save started before leaving a day may still be on its
 * way when the person comes back; reading then would show the old record, and a blank form saved over it would erase
 * it (#71). This is false until no write whose key path starts with one of `prefixes` is pending, then stays true, so
 * the card's own saves do not hide it.
 */
export function useReadAfterWrites(...prefixes: string[]) {
  const pending =
    useIsMutating({
      predicate: (mutation) => {
        const path = keyPath(mutation.options.mutationKey);
        return path !== undefined && prefixes.some((prefix) => path.startsWith(prefix));
      },
    }) > 0;
  const [ready, setReady] = useState(!pending);
  if (!ready && !pending) setReady(true);
  return ready;
}

/**
 * Puts a write's answer into the cache as the key's data. A read of the same key still on its way left before the
 * write landed, so it is cancelled first and cannot put the older answer back.
 */
export function putAnswer<T>(client: QueryClient, key: QueryKey, data: T) {
  void client.cancelQueries({ queryKey: key, exact: true });
  client.setQueryData<T>(key, data);
}
