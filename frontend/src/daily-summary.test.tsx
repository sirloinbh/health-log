import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { cardIds } from './daily-card-ids';
import { DaySummaryBlock } from './daily-summary';
import { refreshAfter } from './lib/query-writes';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Records = { meals: boolean; body: boolean; check: boolean; sleep: boolean };
const answer = (records: Records, streak: number) => {
  const done = Object.values(records).filter(Boolean).length;
  return new Response(JSON.stringify({ date: '2026-03-15', records, done, total: 4, streak }));
};

const show = (respond: () => Response) => {
  const fetchMock = vi.fn(() => Promise.resolve(respond()));
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <div id={cardIds.meals} tabIndex={-1} />
      <DaySummaryBlock date="2026-03-15" />
    </QueryClientProvider>,
  );
  return { client, fetchMock };
};

test('the checklist says which records the day has, in text, and the streak', async () => {
  show(() => answer({ meals: true, body: false, check: true, sleep: false }, 3));
  expect(await screen.findByText('2 of 4 records for this day')).toBeInTheDocument();
  const item = (name: string) => screen.getByText(name).closest('li')!;
  expect(within(item('Meals')).getByText('(done)')).toBeInTheDocument();
  expect(within(item('Body')).getByText('(to do)')).toBeInTheDocument();
  expect(within(item('Daily check')).getByText('(done)')).toBeInTheDocument();
  expect(within(item('Sleep')).getByText('(to do)')).toBeInTheDocument();
  expect(screen.getByText('3 days streak')).toBeInTheDocument();
  expect(screen.getByText('Finish this day to keep it going.')).toBeInTheDocument();
  expect(screen.queryByRole('status', { name: /All records/ })).not.toBeInTheDocument();
});

test('a day with all four shows the success mark and the streak', async () => {
  show(() => answer({ meals: true, body: true, check: true, sleep: true }, 5));
  expect(await screen.findByText('4 of 4 records for this day')).toBeInTheDocument();
  expect(screen.getByText('5 days streak')).toBeInTheDocument();
  expect(screen.getByText('Every record of this day is in.')).toBeInTheDocument();
  expect(document.querySelector('[data-slot="success-checkmark"]')).not.toBeNull();
});

test('a day with nothing yet starts no streak', async () => {
  show(() => answer({ meals: false, body: false, check: false, sleep: false }, 0));
  expect(await screen.findByText('No streak')).toBeInTheDocument();
  expect(screen.getByText('Finish a day to start one.')).toBeInTheDocument();
});

test('a step leads to its card and puts focus there', async () => {
  show(() => answer({ meals: false, body: false, check: false, sleep: false }, 0));
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  await screen.findByText('0 of 4 records for this day');
  const meals = screen.getByText('Meals').closest('li')!;
  fireEvent.click(within(meals).getByRole('button', { name: 'Go to card' }));
  expect(scroll).toHaveBeenCalled();
  expect(document.getElementById(cardIds.meals)).toHaveFocus();
});

test('a save of a record reads the summary again without a reload', async () => {
  let saved = false;
  const { client, fetchMock } = show(() =>
    saved
      ? answer({ meals: true, body: false, check: false, sleep: false }, 0)
      : answer({ meals: false, body: false, check: false, sleep: false }, 0),
  );
  await screen.findByText('0 of 4 records for this day');
  saved = true;
  act(() => refreshAfter(client, '/api/meals/2026-03-15'));
  expect(await screen.findByText('1 of 4 records for this day')).toBeInTheDocument();
  expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
});

test('a save that is not a record does not read it again', async () => {
  const { client, fetchMock } = show(() =>
    answer({ meals: false, body: false, check: false, sleep: false }, 0),
  );
  await screen.findByText('0 of 4 records for this day');
  const before = fetchMock.mock.calls.length;
  act(() => refreshAfter(client, '/api/symptoms/2026-03-15'));
  await waitFor(() => expect(fetchMock.mock.calls.length).toBe(before));
});

test('a failed read says so instead of showing nothing', async () => {
  show(() => new Response(JSON.stringify({ error: 'Server error' }), { status: 500 }));
  expect(await screen.findByText(/Server error|went wrong|could not/i)).toBeInTheDocument();
});

test('a failed refresh keeps the checklist on screen', async () => {
  let broken = false;
  const { client, fetchMock } = show(() =>
    broken
      ? new Response(JSON.stringify({ error: 'Server error' }), { status: 500 })
      : answer({ meals: true, body: false, check: false, sleep: false }, 0),
  );
  await screen.findByText('1 of 4 records for this day');
  broken = true;
  act(() => refreshAfter(client, '/api/meals/2026-03-15'));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(
      client
        .getQueryCache()
        .getAll()
        .map((query) => query.state.status),
    ).toEqual(['error']),
  );
  expect(screen.getByText('1 of 4 records for this day')).toBeInTheDocument();
  expect(screen.queryByText('Server error')).not.toBeInTheDocument();
});

test('Try again reads the day after a failed first read', async () => {
  let broken = true;
  show(() =>
    broken
      ? new Response(JSON.stringify({ error: 'Server error' }), { status: 500 })
      : answer({ meals: true, body: false, check: false, sleep: false }, 0),
  );
  const again = await screen.findByRole('button', { name: 'Try again' });
  broken = false;
  fireEvent.click(again);
  expect(await screen.findByText('1 of 4 records for this day')).toBeInTheDocument();
});

test('loading is announced as a labelled status', async () => {
  show(() => answer({ meals: false, body: false, check: false, sleep: false }, 0));
  const name = 'Loading what this day has';
  expect(screen.getByRole('status', { name })).toHaveAttribute('aria-busy', 'true');
  await screen.findByText('0 of 4 records for this day');
  expect(screen.queryByRole('status', { name })).not.toBeInTheDocument();
});
