import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';

import { toast } from './components/ui/sonner';
import { QuickEntryPage } from './quick-entry';
import { renderWithQuery } from './test/query';

const today = '2026-11-26';

const recent = ['Kimchi stew', 'Ramen'];

// The meal day the add answers with; the page only needs it to be a day.
const mealDay = {
  date: today,
  entries: [],
  totals: {},
  junk: { week: {}, month: {} },
};

type Sent = { url: string; method: string; body: unknown; headers: Headers };

/** Answers the page's reads and writes; `sent` keeps every request in order. */
const serve = ({
  items = recent,
  junk = [],
  failMeal = false,
  foods = [],
}: {
  items?: string[];
  /** The recent items that were junk food last time. */
  junk?: string[];
  failMeal?: boolean;
  foods?: { id: number; name: string; brand: string | null; isJunk: boolean }[];
} = {}) => {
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
      if (url.startsWith('/api/foods?q=')) return reply({ foods, nextOffset: null });
      if (url === '/api/meals/recent')
        return reply({ items: items.map((name) => ({ name, isJunk: junk.includes(name) })) });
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

afterEach(() => {
  vi.useRealTimers();
});

test('a tap records one serving of a recent item, with no meal chosen', async () => {
  const success = vi.spyOn(toast, 'success').mockImplementation(() => '');
  const sent = serve();
  renderPage();
  expect(screen.getByRole('heading', { level: 1, name: 'Quick entry' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Lunch' })).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Add Kimchi stew' }));
  await waitFor(() => expect(success).toHaveBeenCalledWith('Recorded'));
  const add = sent.find(({ method, url }) => method === 'POST' && url === `/api/meals/${today}`)!;
  expect(add.body).toEqual({ servings: 1, name: 'Kimchi stew' });
  // Sent with a key, so a retry after no answer is not recorded twice (#196).
  expect(add.headers.get('Idempotency-Key')).toBeTruthy();
});

test('a typed item is added with one serving and the field clears', async () => {
  const success = vi.spyOn(toast, 'success').mockImplementation(() => '');
  const sent = serve();
  renderPage();
  const field = await screen.findByLabelText('What did you eat?');
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await screen.findByText('Enter what you ate')).toBeInTheDocument();
  fireEvent.change(field, { target: { value: '  Oat latte ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(success).toHaveBeenCalledWith('Recorded'));
  const add = sent.find(({ method, url }) => method === 'POST' && url === `/api/meals/${today}`)!;
  expect(add.body).toEqual({ servings: 1, name: 'Oat latte' });
  await waitFor(() => expect(field).toHaveValue(''));
});

test.each(['a tap', 'typing the name'])(
  'a junk food added again by %s is junk food again (#535)',
  async (way) => {
    const sent = serve({ junk: ['Ramen'] });
    renderPage();
    const button = await screen.findByRole('button', { name: 'Add Ramen' });
    if (way === 'a tap') fireEvent.click(button);
    else {
      fireEvent.change(screen.getByLabelText('What did you eat?'), { target: { value: 'Ramen' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    }
    await waitFor(() => expect(sent.some(({ method }) => method === 'POST')).toBe(true));
    expect(sent.find(({ method }) => method === 'POST')?.body).toEqual({
      servings: 1,
      name: 'Ramen',
      isJunk: true,
    });
  },
);

test('a failed add says why next to the items', async () => {
  serve({ failMeal: true });
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: 'Add Kimchi stew' }));
  expect(await screen.findByText(/Server broke/)).toBeInTheDocument();
});

test('water is no longer counted here', async () => {
  serve();
  renderPage();
  await screen.findByRole('heading', { name: 'What I ate' });
  expect(screen.queryByRole('heading', { name: 'Water' })).not.toBeInTheDocument();
});

test('with no recent items it points to the daily record', async () => {
  serve({ items: [] });
  renderPage();
  expect(await screen.findByText(/Nothing eaten yet/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'daily record' })).toHaveAttribute(
    'href',
    `/daily/${today}`,
  );
});

test('before the server gives today, nothing can be recorded', () => {
  serve();
  renderPage({ state: 'loading' });
  expect(screen.getByText('Checking server…')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Water' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'What I ate' })).not.toBeInTheDocument();
});

test('a stored food that matches what is typed is suggested and added by id', async () => {
  const sent = serve({ foods: [{ id: 7, name: 'Ramen', brand: 'Nongshim', isJunk: false }] });
  renderPage();
  await screen.findByRole('button', { name: 'Add Ramen' });
  fireEvent.change(screen.getByLabelText('What did you eat?'), { target: { value: 'nong' } });
  const option = await screen.findByRole('option', { name: 'Nongshim Ramen' });
  // The typed words are marked in the suggestion (#492).
  expect(within(option).getByText('Nong', { selector: 'mark' })).toBeInTheDocument();
  fireEvent.click(option);
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(sent.some(({ method }) => method === 'POST')).toBe(true));
  expect(sent.find(({ method }) => method === 'POST')?.body).toEqual({ foodId: 7, servings: 1 });
});

test('a name no stored food matches says it is added as typed', async () => {
  serve();
  renderPage();
  await screen.findByRole('button', { name: 'Add Ramen' });
  fireEvent.change(screen.getByLabelText('What did you eat?'), {
    target: { value: 'Grandma soup' },
  });
  expect(
    await screen.findByText('No stored food matches. It is added as typed.'),
  ).toBeInTheDocument();
});
