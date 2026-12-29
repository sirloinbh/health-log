import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';

import { App } from './app';
import { MealCard } from './meals';
import { mainMenu } from './test/main-menu';
import { renderWithQuery } from './test/query';

// The files a deploy has replaced: importing them fails.
vi.mock('./labs', () => {
  throw new TypeError('Failed to fetch dynamically imported module');
});
vi.mock('./add-food-panel', () => {
  throw new TypeError('Failed to fetch dynamically imported module');
});

const noTotal = { value: null, missing: 0 };
const noJunk = { from: '2026-03-09', to: '2026-03-15', times: 0, days: 0, calories: noTotal };
const emptyDay = {
  entries: [],
  totals: Object.fromEntries(
    ['calories', 'carbs', 'protein', 'fat', 'sugars', 'sodium'].map((key) => [key, noTotal]),
  ),
  junk: { week: noJunk, month: noJunk },
};

beforeEach(() => {
  // React reports every caught failure on the console.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

test('a page that cannot be loaded shows an error with Reload, and the menu still works (#533)', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ error: 'Not now' }), { status: 500 })),
    ),
  );
  window.history.replaceState(null, '', '/labs');
  render(<App />);
  expect(
    await screen.findByRole('heading', { name: 'This page could not be shown' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();

  fireEvent.click(await waitFor(() => mainMenu().querySelector('a[href="/daily"]')!));
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Daily record' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reload' })).not.toBeInTheDocument();
});

test('a food form that cannot be loaded leaves the meal card usable (#533)', async () => {
  const fetch = vi.fn((url: string, init?: RequestInit) =>
    Promise.resolve(
      new Response(
        JSON.stringify(
          url === '/api/meals/recent' ? { items: [{ name: 'Ramen', isJunk: false }] } : emptyDay,
        ),
        { status: init?.method === 'POST' ? 201 : 200 },
      ),
    ),
  );
  vi.stubGlobal('fetch', fetch);
  renderWithQuery(<MealCard date="2026-03-15" />);
  expect(await screen.findByText(/Could not load the form for adding food/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  expect(screen.getByText('Nothing recorded yet.')).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Add Ramen' }));
  await waitFor(() =>
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true),
  );
});
