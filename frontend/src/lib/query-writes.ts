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

import { weekDays, weekStart } from '../components/period-nav/periods';
import { RequestError, requestJson } from './api';
import { apiKey, type ApiRequest } from './query';
import { createRetryKeys } from './retry-keys';

const goalsDays = '/api/goals/days';
const keyPath = (key: QueryKey | undefined) => (typeof key?.[0] === 'string' ? key[0] : undefined);

/** The day a path under `/api/<record>/` is for. */
const dayIn = (record: string, path: string) =>
  new RegExp(`^/api/${record}/(\\d{4}-\\d{2}-\\d{2})`).exec(path)?.[1];

/** The Monday-to-Sunday week `date` is in. */
export const weekOf = (date: string) => weekDays(weekStart(date, 1));

/**
 * The goals-day keys a write to `path` changes: a day's meals judge that day, a day's check judges every day of its
 * Monday-to-Sunday week (sober days), and the goals judge them all. Other writes change no goal result.
 */
function goalKeysChangedBy(path: string): QueryKey[] {
  const meals = dayIn('meals', path);
  if (meals) return [apiKey(goalsDays, meals)];
  const check = dayIn('checks', path);
  if (check) return weekOf(check).map((day) => apiKey(goalsDays, day));
  if (path.startsWith('/api/goals')) return [apiKey(goalsDays)];
  return [];
}

// The report counts all of these; the day summary only says whether a day has meals, a body record and a check.
const inReport = /^\/api\/(meals|checks|body|intake|symptoms|goals)\b/;
const inDaySummary = /^\/api\/(meals|checks|body)\b/;

/** A cached check day shows the rates of its week and month, so a check saved on another day of either changes them. */
function sharesRatesWith(saved: string, key: QueryKey) {
  const day = dayIn('checks', keyPath(key) ?? '');
  // The saved day itself already has the write's answer.
  if (!day || day === saved) return false;
  return day.slice(0, 7) === saved.slice(0, 7) || weekOf(saved).includes(day);
}

/**
 * Marks everything worked out from the record at `path` as old after it changed (#541): the goal results, the report,
 * the day summary and the rates of other check days. What is on screen is read again; the rest when it is next opened.
 */
export function refreshAfter(client: QueryClient, path: string) {
  const keys = goalKeysChangedBy(path);
  if (inReport.test(path)) keys.push(apiKey('/api/report'));
  if (inDaySummary.test(path)) keys.push(apiKey('/api/day-summary'));
  for (const queryKey of keys) void client.invalidateQueries({ queryKey });
  const check = dayIn('checks', path);
  if (check)
    void client.invalidateQueries({ predicate: (query) => sharesRatesWith(check, query.queryKey) });
}

/**
 * A write whose variables are its request. `writes` is the key of what it changes (`apiKey(path)`); it becomes the
 * mutationKey. After it succeeds, `invalidate` keys are read again and the write stays pending until they are (reads
 * on their way are cancelled first, so none answers with data from before the write), and what is worked out from the
 * record (`refreshAfter`) is marked old without waiting for it.
 *
 * A POST adds a record, so it carries an Idempotency-Key (#196, #538): a failure may only be a lost answer, and sending
 * the same request again must not store it twice. The key stays until that request succeeds or another one is sent; a
 * refused request stored nothing under it and simply runs again. Routes that do not use the key ignore it. Where the same
 * request can also be a new action, `attempt` tells them apart: another value gets another key.
 *
 * With `inOrder`, writes with the same `writes` key run one after another, also those of a card that is gone.
 */
export function useApiWrite<TData = unknown>(
  writes: QueryKey,
  options: {
    invalidate?: readonly QueryKey[];
    onSuccess?: (data: TData) => void;
    onError?: (error: RequestError) => void;
    inOrder?: boolean;
  } = {},
) {
  const client = useQueryClient();
  const [retryKeys] = useState(() => createRetryKeys());
  return useMutation<TData, RequestError, Omit<ApiRequest, 'headers'> & { attempt?: string }>({
    mutationKey: writes,
    ...(options.inOrder && { scope: { id: JSON.stringify(writes) } }),
    mutationFn: async ({ path, method = 'POST', body, attempt }) => {
      if (method !== 'POST') return requestJson<TData>(path, { method, body });
      const key = retryKeys.keyFor(JSON.stringify([path, body, attempt]));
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
      refreshAfter(client, request.path);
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
