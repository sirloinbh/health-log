import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { toast } from './components/ui/sonner';
import { IntakeCard } from './intake';
import type { IntakeDay, IntakeKind } from './intake-text';
import { renderWithQuery } from './test/query';

const date = '2026-11-04';
const dayOf = (counts: Partial<Record<IntakeKind, number>>): IntakeDay => {
  const mg = { coffee: 95, tea: 40, energy: 80, other_caffeine: 50 };
  const kinds = Object.fromEntries(
    Object.entries(mg).map(([kind, each]) => {
      const count = counts[kind as IntakeKind] ?? 0;
      return [kind, { count, amount: count * each }];
    }),
  ) as IntakeDay['kinds'];
  return {
    date,
    kinds,
    caffeineMg:
      kinds.coffee.amount + kinds.tea.amount + kinds.energy.amount + kinds.other_caffeine.amount,
  };
};

type Reply = { status?: number; body?: unknown };
const server = (...replies: Reply[]) => {
  const fetchMock = vi.fn(() => {
    const { status = 200, body } = replies.shift() ?? {};
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
const call = (fetchMock: ReturnType<typeof server>, index: number) => {
  const [url, init] = fetchMock.mock.calls[index] as unknown as [string, RequestInit | undefined];
  return {
    url,
    method: init?.method ?? 'GET',
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
  };
};

test('shows the counts and totals of the day, minus is off at 0', async () => {
  const fetchMock = server({ body: dayOf({ tea: 2, coffee: 1 }) });
  renderWithQuery(<IntakeCard date={date} />);
  expect(await screen.findByText('Caffeine 175 mg')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Remove one coffee' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: /water/i })).not.toBeInTheDocument();
  const none = screen.getByRole('button', { name: 'Remove one energy drink' });
  expect(none).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(none);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('plus adds a drink, minus removes one, and the answer replaces the counts', async () => {
  const fetchMock = server(
    { body: dayOf({}) },
    { status: 201, body: dayOf({ coffee: 1 }) },
    { body: dayOf({}) },
  );
  renderWithQuery(<IntakeCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add one coffee' }));
  expect(await screen.findByText('Caffeine 95 mg')).toBeInTheDocument();
  expect(call(fetchMock, 1)).toEqual({
    url: `/api/intake/${date}`,
    method: 'POST',
    body: { kind: 'coffee' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Remove one coffee' }));
  expect(await screen.findByText('Caffeine 0 mg')).toBeInTheDocument();
  expect(call(fetchMock, 2)).toMatchObject({
    url: `/api/intake/${date}/coffee`,
    method: 'DELETE',
  });
  expect(screen.getByRole('button', { name: 'Remove one coffee' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
});

/** A server with a day of its own. Each write waits until the test calls `next` with its number. */
const dayServer = (start: number, answer: (write: number) => 'ok' | 'lost' | 'refused') => {
  const state = { coffee: start, writes: 0 };
  const seen = new Set<string | null>();
  const keys: (string | null)[] = [];
  const open: (() => void)[] = [];
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET') return new Response(JSON.stringify(dayOf({ coffee: state.coffee })));
    state.writes += 1;
    const result = answer(state.writes);
    await new Promise<void>((resolve) => open.push(resolve));
    if (result !== 'refused') {
      if (method === 'DELETE') state.coffee -= 1;
      else {
        const key = new Headers(init?.headers).get('Idempotency-Key');
        keys.push(key);
        if (!seen.has(key)) state.coffee += 1;
        seen.add(key);
      }
    }
    return result === 'ok'
      ? new Response(JSON.stringify(dayOf({ coffee: state.coffee })), { status: 201 })
      : new Response(JSON.stringify({ error: 'Bad gateway' }), { status: 502 });
  });
  vi.stubGlobal('fetch', fetchMock);
  const next = async (write: number) => {
    await waitFor(() => expect(state.writes).toBe(write));
    open.shift()?.();
  };
  return { state, keys, next };
};
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

test('two quick taps run one after another and end with the count the server holds', async () => {
  const { state, keys, next } = dayServer(0, () => 'ok');
  renderWithQuery(<IntakeCard date={date} />);
  await screen.findByText('Caffeine 0 mg');
  tap('Add one coffee');
  tap('Add one coffee');
  await waitFor(() => expect(state.writes).toBe(1));
  // The second tap waits for the first answer, so no older answer can land after a newer one.
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(state.writes).toBe(1);
  await next(1);
  await next(2);
  expect(await screen.findByText('Caffeine 190 mg')).toBeInTheDocument();
  expect(state.coffee).toBe(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).not.toBe(keys[0]);
});

test('a refused tap shows the reason and keeps the count', async () => {
  const error = vi.spyOn(toast, 'error').mockImplementation(() => '');
  const { next } = dayServer(1, () => 'refused');
  renderWithQuery(<IntakeCard date={date} />);
  await screen.findByText('Caffeine 95 mg');
  tap('Add one coffee');
  await next(1);
  await waitFor(() => expect(error).toHaveBeenCalledWith('Bad gateway'));
  expect(screen.getByText('Caffeine 95 mg')).toBeInTheDocument();
});

test('a tap whose answer was lost shows the stored drink, and the next tap adds another', async () => {
  vi.spyOn(toast, 'error').mockImplementation(() => '');
  const { state, next } = dayServer(0, (write) => (write === 1 ? 'lost' : 'ok'));
  renderWithQuery(<IntakeCard date={date} />);
  await screen.findByText('Caffeine 0 mg');
  tap('Add one coffee');
  await next(1);
  expect(await screen.findByText('Caffeine 95 mg')).toBeInTheDocument();
  tap('Add one coffee');
  await next(2);
  expect(await screen.findByText('Caffeine 190 mg')).toBeInTheDocument();
  expect(state.coffee).toBe(2);
});

test('a tap repeated before the count was read again stores one drink', async () => {
  vi.spyOn(toast, 'error').mockImplementation(() => '');
  const { state, keys, next } = dayServer(0, (write) => (write === 1 ? 'lost' : 'ok'));
  renderWithQuery(<IntakeCard date={date} />);
  await screen.findByText('Caffeine 0 mg');
  tap('Add one coffee');
  // Pressed again while the card still shows 0.
  tap('Add one coffee');
  await next(1);
  await next(2);
  expect(await screen.findByText('Caffeine 95 mg')).toBeInTheDocument();
  expect(state.coffee).toBe(1);
  expect(keys[1]).toBe(keys[0]);
});

test('an add after a lost add and a remove is a new drink', async () => {
  vi.spyOn(toast, 'error').mockImplementation(() => '');
  const { state, next } = dayServer(1, (write) => (write === 1 ? 'lost' : 'ok'));
  renderWithQuery(<IntakeCard date={date} />);
  await screen.findByText('Caffeine 95 mg');
  tap('Add one coffee');
  await next(1);
  await screen.findByText('Caffeine 190 mg');
  tap('Remove one coffee');
  await next(2);
  await screen.findByText('Caffeine 95 mg');
  tap('Add one coffee');
  await next(3);
  expect(await screen.findByText('Caffeine 190 mg')).toBeInTheDocument();
  expect(state.coffee).toBe(2);
});

test('a failed read says why and Try again reads again', async () => {
  const fetchMock = server(
    { status: 400, body: { error: 'The date is not valid' } },
    { body: dayOf({}) },
  );
  renderWithQuery(<IntakeCard date={date} />);
  expect(await screen.findByText('The date is not valid')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Caffeine 0 mg')).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
