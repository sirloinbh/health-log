import { fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';

import { toast } from './components/ui/sonner';
import type { FoodOption } from './meal-entry';
import { QuickEntryPage } from './quick-entry';
import { renderWithQuery } from './test/query';

const today = '2026-11-26';

const food = (id: number, name: string, calories: number | null, isJunk = false): FoodOption => ({
  id,
  name,
  brand: null,
  servingSize: 1,
  servingUnit: 'bowl',
  calories,
  isJunk,
});
const recent = [food(7, 'Kimchi stew', 450), food(9, 'Ramen', 500, true)];

// The meal day the add answers with; the page only needs it to be a day.
const mealDay = {
  date: today,
  entries: [],
  times: { breakfast: null, lunch: null, dinner: null, snack: null },
  totals: {},
  junk: { week: {}, month: {} },
};

type Sent = { url: string; method: string; body: unknown; headers: Headers };

/** Answers the page's reads and writes; `sent` keeps every request in order. */
const serve = ({
  foods = recent,
  failMeal = false,
}: { foods?: FoodOption[]; failMeal?: boolean } = {}) => {
  const sent: Sent[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      sent.push({
        url,
        method,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
        headers: new Headers(init?.headers),
      });
      const reply = (body: unknown, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(body), { status }));
      if (url === '/api/foods/recent') return reply({ foods });
      if (url === `/api/meals/${today}` && method === 'POST')
        return failMeal ? reply({ error: 'Server broke' }, 500) : reply(mealDay, 201);
      return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
    }),
  );
  return sent;
};

const renderPage = (
  health: Parameters<typeof QuickEntryPage>[0]['health'] = { state: 'ok', today },
) =>
  renderWithQuery(
    <MemoryRouter>
      <QuickEntryPage health={health} dailyPath="/daily" />
    </MemoryRouter>,
  );

/** The device clock at `time` in Seoul; only Date is faked, so timers and promises run as usual. */
const at = (time: string) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${today}T${time}:00+09:00`));
};

afterEach(() => {
  vi.useRealTimers();
});

test('the meal for the time of day is chosen, and a tap records one serving in it', async () => {
  at('12:30');
  const success = vi.spyOn(toast, 'success').mockImplementation(() => '');
  const sent = serve();
  renderPage();
  expect(screen.getByRole('heading', { level: 1, name: 'Quick entry' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Lunch' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Breakfast' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Add Kimchi stew to lunch' }));
  await waitFor(() => expect(success).toHaveBeenCalledWith('Recorded'));
  const add = sent.find(({ method, url }) => method === 'POST' && url === `/api/meals/${today}`)!;
  expect(add.body).toEqual({ meal: 'lunch', servings: 1, foodId: 7 });
  // Sent with a key, so a retry after no answer is not recorded twice (#196).
  expect(add.headers.get('Idempotency-Key')).toBeTruthy();
});

test('another meal can be chosen before the tap', async () => {
  at('22:10');
  vi.spyOn(toast, 'success').mockImplementation(() => '');
  const sent = serve();
  renderPage();
  expect(screen.getByRole('button', { name: 'Snack' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Dinner' }));
  expect(screen.getByRole('button', { name: 'Dinner' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(await screen.findByRole('button', { name: 'Add Ramen to dinner' }));
  await waitFor(() =>
    expect(
      sent.some(
        ({ method, body }) => method === 'POST' && (body as { meal?: string })?.meal === 'dinner',
      ),
    ).toBe(true),
  );
});

/** The app going to the background and coming back at `time`. */
const comeBackAt = (time: string) => {
  vi.setSystemTime(new Date(`${today}T${time}:00+09:00`));
  document.dispatchEvent(new Event('visibilitychange'));
};

test('coming back in another part of the day chooses that meal', async () => {
  at('08:00');
  serve();
  renderPage();
  expect(screen.getByRole('button', { name: 'Breakfast' })).toHaveAttribute('aria-pressed', 'true');
  comeBackAt('12:40');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Lunch' })).toHaveAttribute('aria-pressed', 'true'),
  );
});

test('a meal picked by hand stays while the time is in the same meal', async () => {
  at('12:00');
  serve();
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Snack' }));
  comeBackAt('14:30');
  expect(screen.getByRole('button', { name: 'Snack' })).toHaveAttribute('aria-pressed', 'true');
  // Past 15:00 it is dinner time, so dinner is chosen.
  comeBackAt('15:10');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Dinner' })).toHaveAttribute('aria-pressed', 'true'),
  );
});

test('a failed add says why next to the foods', async () => {
  at('08:00');
  serve({ failMeal: true });
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: 'Add Kimchi stew to breakfast' }));
  expect(await screen.findByText(/Server broke/)).toBeInTheDocument();
});

test('water is no longer counted here', async () => {
  serve();
  renderPage();
  await screen.findByRole('heading', { name: 'Meal' });
  expect(screen.queryByRole('heading', { name: 'Water' })).not.toBeInTheDocument();
});

test('with no recent foods it points to the daily record', async () => {
  serve({ foods: [] });
  renderPage();
  expect(await screen.findByText(/No recent foods yet/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'daily record' })).toHaveAttribute(
    'href',
    `/daily/${today}`,
  );
});

test('before the server gives today, nothing can be recorded', () => {
  serve();
  renderPage({ state: 'loading' });
  expect(screen.getByText('Checking server…')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Meal' })).not.toBeInTheDocument();
});
