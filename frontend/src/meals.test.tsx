import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import { toast } from './components/ui/sonner';
import { GoalsCard } from './goals';
import { MealCard } from './meals';
import { at } from './test/at';
import { findLive, queryLive } from './test/live';
import { renderWithQuery } from './test/query';
import { UnsavedFormsContext } from './unsaved-forms';

const date = '2026-03-15';
const noTotal = { value: null, missing: 0 };
const emptyTotals = {
  calories: noTotal,
  carbs: noTotal,
  protein: noTotal,
  fat: noTotal,
  sugars: noTotal,
  sodium: noTotal,
};
const noJunkPeriod = (from: string, to: string) => ({
  from,
  to,
  times: 0,
  days: 0,
  calories: { value: null, missing: 0 },
});
const noJunk = {
  week: noJunkPeriod('2026-03-09', '2026-03-15'),
  month: noJunkPeriod('2026-03-01', '2026-03-31'),
};
const emptyDay = { entries: [], totals: emptyTotals, junk: noJunk };
const entry = {
  id: 1,
  name: 'Ramen',
  brand: null,
  servings: 1.5,
  servingSize: null,
  servingUnit: null,
  calories: 450,
  carbs: null,
  protein: null,
  fat: null,
  sugars: null,
  sodium: null,
  isJunk: false,
};
const oneEntry = {
  entries: [entry],
  junk: noJunk,
  totals: {
    ...emptyTotals,
    calories: { value: 450, missing: 0 },
    sodium: { value: null, missing: 1 },
  },
};

type Sent = { url: string; method: string; body: unknown; headers: Headers };
type Reply = { status?: number; body?: unknown };

/**
 * Answers by address. `day` is the answer to each read of the day (the last one repeats), `write`
 * the answer to each change in order, and the recent items list comes from `recent`. `sent` keeps
 * every request in order.
 */
const serve = ({
  day = [{ body: emptyDay }] as Reply[],
  write = [] as Reply[],
  recent = [] as string[],
  /** The recent items that were junk food last time. */
  junk = [] as string[],
  foods = [] as { id: number; name: string; brand: string | null; isJunk: boolean }[],
} = {}) => {
  const sent: Sent[] = [];
  const reads = [...day];
  const writes = [...write];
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
      const answer = (reply: Reply | undefined) => {
        if (!reply) return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        const { status = 200, body } = reply;
        return Promise.resolve(
          new Response(body === undefined ? null : JSON.stringify(body), { status }),
        );
      };
      if (url === '/api/meals/recent') {
        return answer({
          body: { items: recent.map((name) => ({ name, isJunk: junk.includes(name) })) },
        });
      }
      if (url.startsWith('/api/foods?q=')) return answer({ body: { foods, nextOffset: null } });
      if (method === 'GET') return answer(reads.length > 1 ? reads.shift() : reads[0]);
      return answer(writes.shift());
    }),
  );
  return sent;
};

/** Opens the Add food panel (a bottom sheet on a phone, a drawer on a wide screen). */
const openPanel = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Add food' }));
  return screen.findByRole('dialog', { name: 'Add food' });
};

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const posts = (sent: Sent[]) => sent.filter(({ method }) => method === 'POST');

test('an item is added with just a name, no meal and no calories', async () => {
  const success = vi.spyOn(toast, 'success').mockImplementation(() => '');
  const sent = serve({ write: [{ status: 201, body: oneEntry }] });
  renderWithQuery(<MealCard date={date} />);
  expect(await screen.findByText('Nothing recorded yet.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Lunch' })).not.toBeInTheDocument();
  await openPanel();
  type('What did you eat?', '  Ramen ');
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await screen.findByText('Ramen')).toBeInTheDocument();
  const add = at(posts(sent), 0);
  expect(add.url).toBe(`/api/meals/${date}`);
  expect(add.body).toEqual({ name: 'Ramen', servings: 1 });
  // Sent with a key, so a retry after no answer is not recorded twice (#196).
  expect(add.headers.get('Idempotency-Key')).toBeTruthy();
  expect(success).toHaveBeenCalledWith('Recorded');
  // The panel closes, and opens again empty for the next item.
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await openPanel();
  expect(screen.getByLabelText('What did you eat?')).toHaveValue('');
  expect(screen.getByLabelText('Amount')).toHaveValue('1');
  success.mockRestore();
});

test('pressing Enter in the field adds the item', async () => {
  const sent = serve({ write: [{ status: 201, body: oneEntry }] });
  renderWithQuery(<MealCard date={date} />);
  await screen.findByText('Nothing recorded yet.');
  await openPanel();
  type('What did you eat?', 'Ramen');
  fireEvent.submit(screen.getByLabelText('What did you eat?').closest('form')!);
  await waitFor(() => expect(posts(sent)).toHaveLength(1));
});

test('the amount and the junk food mark are sent when set', async () => {
  const sent = serve({ write: [{ status: 201, body: oneEntry }] });
  renderWithQuery(<MealCard date={date} />);
  await screen.findByText('Nothing recorded yet.');
  await openPanel();
  type('What did you eat?', 'Pizza');
  type('Amount', '2.5');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Junk food' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(posts(sent)).toHaveLength(1));
  expect(at(posts(sent), 0).body).toEqual({ name: 'Pizza', servings: 2.5, isJunk: true });
});

test('an empty name or a bad amount explains itself and sends nothing', async () => {
  const sent = serve();
  renderWithQuery(<MealCard date={date} />);
  await screen.findByText('Nothing recorded yet.');
  await openPanel();
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await findLive('alert')).toHaveTextContent('Enter what you ate');
  type('What did you eat?', 'Ramen');
  type('Amount', '0');
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await findLive('alert')).toHaveTextContent('The amount must be greater than 0');
  type('Amount', '1.555');
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await findLive('alert')).toHaveTextContent('at most 2 decimal places');
  type('Amount', 'abc');
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await findLive('alert')).toHaveTextContent('Amount: enter digits only');
  expect(posts(sent)).toEqual([]);
});

test('the server refusing an item shows why and keeps what was typed', async () => {
  serve({ write: [{ status: 400, body: { error: 'Enter a food name' } }] });
  renderWithQuery(<MealCard date={date} />);
  await screen.findByText('Nothing recorded yet.');
  await openPanel();
  type('What did you eat?', 'Ramen');
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await findLive('alert')).toHaveTextContent('Enter a food name');
  expect(screen.getByLabelText('What did you eat?')).toHaveValue('Ramen');
});

test('recent items are one tap to add one serving', async () => {
  const sent = serve({ recent: ['Ramen', 'Chicken'], write: [{ status: 201, body: oneEntry }] });
  renderWithQuery(<MealCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add Chicken' }));
  await waitFor(() => expect(posts(sent)).toHaveLength(1));
  expect(at(posts(sent), 0).body).toEqual({ name: 'Chicken', servings: 1 });
});

test('an item shows its amount and calories, and the totals say when a value is unknown', async () => {
  serve({ day: [{ body: oneEntry }] });
  renderWithQuery(<MealCard date={date} />);
  expect(await screen.findByText('Ramen')).toBeInTheDocument();
  expect(screen.getByText(/1.5 servings/)).toBeInTheDocument();
  expect(screen.getAllByText(/450/).length).toBeGreaterThan(0);
  expect(screen.getByText(/Some foods have unknown values/)).toBeInTheDocument();
});

test('an item of one serving says "1 serving"', async () => {
  serve({ day: [{ body: { ...oneEntry, entries: [{ ...entry, servings: 1 }] } }] });
  renderWithQuery(<MealCard date={date} />);
  expect(await screen.findByText(/1 serving ·/)).toBeInTheDocument();
});

test('deleting asks first, updates the totals, and returns focus to the card', async () => {
  const sent = serve({ day: [{ body: oneEntry }], write: [{ body: emptyDay }] });
  renderWithQuery(<MealCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Ramen' }));
  expect(sent.some(({ method }) => method === 'DELETE')).toBe(false);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('Nothing recorded yet.')).toBeInTheDocument();
  expect(sent.find(({ method }) => method === 'DELETE')!.url).toBe(`/api/meals/${date}/entries/1`);
  await waitFor(() => expect(screen.getByText('What I ate').parentElement).toHaveFocus());
});

test('cancelling a delete returns focus to its own button', async () => {
  serve({ day: [{ body: oneEntry }] });
  renderWithQuery(<MealCard date={date} />);
  const remove = await screen.findByRole('button', { name: 'Delete Ramen' });
  remove.focus();
  fireEvent.click(remove);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Delete Ramen' })).toHaveFocus());
});

test('an item already gone counts as deleted and the day is read again', async () => {
  serve({
    day: [{ body: oneEntry }, { body: emptyDay }],
    write: [{ status: 404, body: { error: 'Meal record not found' } }],
  });
  renderWithQuery(<MealCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Ramen' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('Nothing recorded yet.')).toBeInTheDocument();
});

test('a failed delete says why and keeps the item and the dialog', async () => {
  const shown = vi.spyOn(toast, 'error').mockImplementation(() => '');
  serve({
    day: [{ body: oneEntry }],
    write: [{ status: 500, body: { error: 'Server error occurred' } }],
  });
  renderWithQuery(<MealCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Ramen' }));
  const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' });
  fireEvent.click(confirm);
  await waitFor(() => expect(confirm).toBeEnabled());
  expect(shown).toHaveBeenCalledWith('Server error occurred');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  shown.mockRestore();
});

test('a failed load offers another try, with no form to add into an unseen day', async () => {
  serve({ day: [{ status: 500, body: { error: 'Server error occurred' } }, { body: oneEntry }] });
  renderWithQuery(<MealCard date={date} />);
  expect(await findLive('alert')).toHaveTextContent('Server error occurred');
  expect(screen.queryByLabelText('What did you eat?')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Ramen')).toBeInTheDocument();
  expect(queryLive('alert')).not.toBeInTheDocument();
});

test('adding that succeeds after leaving the day still says so', async () => {
  const shown = vi.spyOn(toast, 'success').mockImplementation(() => '');
  let finish = (_response: Response) => {};
  const inner = vi.fn((url: string, init?: RequestInit) => {
    if (url === '/api/meals/recent') {
      return Promise.resolve(new Response(JSON.stringify({ items: [] })));
    }
    if (init?.method === 'POST') return new Promise<Response>((resolve) => (finish = resolve));
    return Promise.resolve(new Response(JSON.stringify(emptyDay)));
  });
  vi.stubGlobal('fetch', inner);
  const { unmount } = renderWithQuery(<MealCard date={date} />);
  await openPanel();
  type('What did you eat?', 'Ramen');
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  unmount();
  await waitFor(() =>
    expect(inner.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true),
  );
  finish(new Response(JSON.stringify(oneEntry), { status: 201 }));
  await waitFor(() => expect(shown).toHaveBeenCalledWith('Meal recorded for 2026-03-15'));
  shown.mockRestore();
});

const estimated = (overrides: object = {}) => ({
  ...oneEntry,
  entries: [
    {
      ...entry,
      servings: 2,
      calories: 1000,
      carbs: 160,
      protein: 24,
      sodium: 3600,
      estimate: 'estimated',
      ...overrides,
    },
  ],
});

test('an estimated item is marked approximate, with its other numbers and a note on the totals', async () => {
  serve({ day: [{ body: estimated() }] });
  renderWithQuery(<MealCard date={date} />);
  expect(await screen.findByText(/≈ 1,000kcal/)).toBeInTheDocument();
  expect(screen.getByText(/\(estimated\)/)).toBeInTheDocument();
  expect(screen.getByText('Carbs 160g · Protein 24g · Sodium 3,600mg')).toBeInTheDocument();
  expect(screen.getByText(/Totals are approximate/)).toBeInTheDocument();
});

test('an item with no estimate says so, and one typed by hand is not marked approximate', async () => {
  serve({
    day: [
      {
        body: {
          ...oneEntry,
          entries: [
            { ...entry, id: 1, calories: null, estimate: 'failed' },
            { ...entry, id: 2, name: 'Rice', calories: 300, estimate: 'manual' },
          ],
        },
      },
    ],
  });
  renderWithQuery(<MealCard date={date} />);
  expect(await screen.findByText(/No estimate/)).toBeInTheDocument();
  expect(screen.queryByText(/Totals are approximate/)).not.toBeInTheDocument();
  expect(screen.queryByText(/\(estimated\)/)).not.toBeInTheDocument();
});

test('an item waiting for its estimate shows it, and the day is read again until it arrives', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  try {
    const sent = serve({
      day: [
        {
          body: estimated({
            estimate: 'pending',
            calories: null,
            carbs: null,
            protein: null,
            sodium: null,
          }),
        },
        { body: estimated() },
      ],
    });
    renderWithQuery(<MealCard date={date} />);
    expect(await screen.findByText(/Estimating…/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Ramen' })).toBeDisabled();
    await vi.advanceTimersByTimeAsync(2600);
    expect(await screen.findByText(/≈ 1,000kcal/)).toBeInTheDocument();
    expect(sent.filter(({ url }) => url === `/api/meals/${date}`)).toHaveLength(2);
    // Nothing is waiting any more, so the reading stops.
    await vi.advanceTimersByTimeAsync(6000);
    expect(sent.filter(({ url }) => url === `/api/meals/${date}`)).toHaveLength(2);
  } finally {
    vi.useRealTimers();
  }
});

test('the goals are judged again when the estimate arrives, with no save in between (#541)', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  try {
    serve({
      day: [
        { body: estimated({ estimate: 'pending', calories: null }) },
        { body: estimated({ estimate: 'pending', calories: null }) },
        { body: estimated() },
      ],
    });
    const meals = vi.mocked(fetch).getMockImplementation()!;
    const goalReads = vi.fn();
    vi.mocked(fetch).mockImplementation((input, init) => {
      if (input !== `/api/goals/days/${date}`) return meals(input, init);
      goalReads();
      const known = goalReads.mock.calls.length > 1;
      const nothing = { entries: 0, total: null, missing: 0 };
      const day = {
        date,
        items: [
          {
            item: 'calories',
            goal: { from: date, target: 2000 },
            status: known ? 'met' : 'unknown',
            actual: { entries: 1, total: known ? 1000 : null, missing: known ? 0 : 1 },
          },
          { item: 'protein', goal: null, status: null, actual: nothing },
          {
            item: 'sober_days',
            goal: null,
            status: null,
            actual: { from: '2026-03-09', to: date, recordedDays: 0, soberDays: 0 },
          },
        ],
        checks: null,
      };
      return Promise.resolve(new Response(JSON.stringify(day)));
    });
    renderWithQuery(
      <MemoryRouter>
        <MealCard date={date} />
        <GoalsCard date={date} />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Estimating…/)).toBeInTheDocument();
    await waitFor(() => expect(goalReads).toHaveBeenCalledTimes(1));
    // Still waiting: nothing to judge again yet.
    await vi.advanceTimersByTimeAsync(2600);
    expect(goalReads).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2600);
    expect(await screen.findByText(/≈ 1,000kcal/)).toBeInTheDocument();
    expect(await screen.findByText(/1,000kcal · Goal/)).toBeInTheDocument();
    expect(goalReads).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

test('numbers typed by hand are sent per serving and replace the estimate', async () => {
  const sent = serve({
    day: [{ body: estimated() }],
    write: [{ body: estimated({ estimate: 'manual', calories: 800 }) }],
  });
  const success = vi.spyOn(toast, 'success').mockImplementation(() => '');
  renderWithQuery(<MealCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Ramen' }));
  const form = screen.getByRole('form', { name: 'Edit Ramen' });
  fireEvent.change(within(form).getByLabelText('Calories (kcal)'), { target: { value: '800' } });
  fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(sent.some(({ method }) => method === 'PATCH')).toBe(true));
  const patch = sent.find(({ method }) => method === 'PATCH')!;
  expect(patch.url).toBe(`/api/meals/${date}/entries/1`);
  // 800 for two servings is 400 each; only the changed number is sent.
  expect(patch.body).toEqual({ calories: 400 });
  await waitFor(() => expect(success).toHaveBeenCalledWith('Item saved'));
  expect(screen.queryByRole('form', { name: 'Edit Ramen' })).not.toBeInTheDocument();
  success.mockRestore();
});

test('the amount and the junk mark of an item can be changed, and its numbers follow the amount (#545)', async () => {
  const sent = serve({
    day: [{ body: estimated() }],
    write: [{ body: estimated({ servings: 3, isJunk: true, calories: 1500 }) }],
  });
  renderWithQuery(<MealCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Ramen' }));
  const form = within(screen.getByRole('form', { name: 'Edit Ramen' }));
  expect(form.getByLabelText('Calories (kcal)')).toHaveValue('1000');
  fireEvent.click(form.getByRole('button', { name: 'Increase amount' }));
  fireEvent.click(form.getByRole('button', { name: 'Increase amount' }));
  expect(form.getByLabelText('Amount')).toHaveValue('3');
  // Two servings were 1,000 kcal, so three are 1,500; it was not typed, so it is not sent.
  expect(form.getByLabelText('Calories (kcal)')).toHaveValue('1500');
  fireEvent.click(form.getByRole('checkbox', { name: 'Junk food' }));
  // A number typed for the whole item is divided by the new amount.
  fireEvent.change(form.getByLabelText('Protein (g)'), { target: { value: '30' } });
  fireEvent.click(form.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(sent.find(({ method }) => method === 'PATCH')?.body).toEqual({
      servings: 3,
      isJunk: true,
      protein: 10,
    }),
  );
  expect(await screen.findByText(/3 servings/)).toBeInTheDocument();
});

test('an amount of zero is explained and nothing is sent (#545)', async () => {
  const sent = serve({ day: [{ body: estimated() }] });
  renderWithQuery(<MealCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Ramen' }));
  const form = within(screen.getByRole('form', { name: 'Edit Ramen' }));
  fireEvent.change(form.getByLabelText('Amount'), { target: { value: '0' } });
  fireEvent.click(form.getByRole('button', { name: 'Save' }));
  expect(await findLive('alert')).toHaveTextContent('The amount must be greater than 0');
  expect(sent.some(({ method }) => method === 'PATCH')).toBe(false);
});

test('changed item numbers count as unsaved input until they are put back (#534)', async () => {
  serve({ day: [{ body: estimated() }] });
  const settled = vi.fn();
  const report = vi.fn(() => settled);
  renderWithQuery(
    <UnsavedFormsContext value={report}>
      <MealCard date={date} />
    </UnsavedFormsContext>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Ramen' }));
  const calories = screen.getByLabelText<HTMLInputElement>('Calories (kcal)');
  const first = calories.value;
  expect(report).not.toHaveBeenCalled();
  fireEvent.change(calories, { target: { value: '800' } });
  expect(report).toHaveBeenCalledTimes(1);
  expect(settled).not.toHaveBeenCalled();
  fireEvent.change(calories, { target: { value: first } });
  expect(settled).toHaveBeenCalledTimes(1);
});

test('a number that cannot be read is explained and nothing is sent', async () => {
  const sent = serve({ day: [{ body: estimated() }] });
  renderWithQuery(<MealCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Ramen' }));
  const form = screen.getByRole('form', { name: 'Edit Ramen' });
  fireEvent.change(within(form).getByLabelText('Fat (g)'), { target: { value: 'lots' } });
  fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
  expect(await findLive('alert')).toHaveTextContent('Fat: enter digits only');
  expect(sent.some(({ method }) => method === 'PATCH')).toBe(false);
});

test('the Add food panel offers recent foods when the box is empty, and a tap fills the box', async () => {
  serve({ recent: ['Ramen', 'Chicken'] });
  renderWithQuery(<MealCard date={date} />);
  const panel = await openPanel();
  const list = within(panel).getByRole('list', { name: 'Recent foods' });
  fireEvent.click(within(list).getByRole('button', { name: 'Chicken' }));
  expect(screen.getByLabelText('What did you eat?')).toHaveValue('Chicken');
  // Typed text takes the place of the recent list.
  expect(within(panel).queryByRole('list', { name: 'Recent foods' })).not.toBeInTheDocument();
});

test('stored foods that match what is typed are suggested and added by id', async () => {
  const sent = serve({
    write: [{ status: 201, body: oneEntry }],
    foods: [{ id: 7, name: 'Ramen', brand: 'Nongshim', isJunk: false }],
  });
  renderWithQuery(<MealCard date={date} />);
  await openPanel();
  type('What did you eat?', 'nong');
  const option = await screen.findByRole('option', { name: 'Nongshim Ramen' });
  // The typed words are marked in the suggestion (#492).
  expect(within(option).getByText('Nong', { selector: 'mark' })).toBeInTheDocument();
  fireEvent.click(option);
  expect(screen.getByLabelText('What did you eat?')).toHaveValue('Nongshim Ramen');
  // The stored food brings its own junk mark.
  expect(screen.getByRole('checkbox', { name: /Junk food/ })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(posts(sent)).toHaveLength(1));
  expect(at(posts(sent), 0).body).toEqual({ foodId: 7, servings: 1 });
});

test('a recent junk food is junk food again when tapped (#535)', async () => {
  const sent = serve({
    recent: ['Pizza', 'Rice'],
    junk: ['Pizza'],
    write: [{ status: 201, body: oneEntry }],
  });
  renderWithQuery(<MealCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add Pizza' }));
  await waitFor(() => expect(posts(sent)).toHaveLength(1));
  expect(at(posts(sent), 0).body).toEqual({ name: 'Pizza', servings: 1, isJunk: true });
});

test('typing a name eaten as junk food ticks the box, and clearing it is sent (#535)', async () => {
  const sent = serve({
    recent: ['Pizza'],
    junk: ['Pizza'],
    write: [
      { status: 201, body: oneEntry },
      { status: 201, body: oneEntry },
    ],
  });
  renderWithQuery(<MealCard date={date} />);
  await screen.findByRole('button', { name: 'Add Pizza' });
  await openPanel();
  type('What did you eat?', 'pizza');
  expect(screen.getByRole('checkbox', { name: 'Junk food' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(posts(sent)).toHaveLength(1));
  expect(at(posts(sent), 0).body).toEqual({ name: 'pizza', servings: 1, isJunk: true });

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await openPanel();
  type('What did you eat?', 'pizza');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Junk food' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(posts(sent)).toHaveLength(2));
  expect(at(posts(sent), 1).body).toEqual({ name: 'pizza', servings: 1, isJunk: false });
});

test('a stored food without the mark does not drop the mark it was last eaten with (#535)', async () => {
  const sent = serve({
    recent: ['Ramen'],
    junk: ['Ramen'],
    foods: [{ id: 9, name: 'Ramen', brand: null, isJunk: false }],
    write: [{ status: 201, body: oneEntry }],
  });
  renderWithQuery(<MealCard date={date} />);
  await openPanel();
  type('What did you eat?', 'Ramen');
  const box = await screen.findByRole('checkbox', { name: 'Junk food (set by the stored food)' });
  expect(box).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(posts(sent)).toHaveLength(1));
  expect(at(posts(sent), 0).body).toEqual({ name: 'Ramen', servings: 1, isJunk: true });
});

test('a name no stored food matches says it is added as typed, and is sent as a name', async () => {
  const sent = serve({ write: [{ status: 201, body: oneEntry }] });
  renderWithQuery(<MealCard date={date} />);
  await openPanel();
  type('What did you eat?', 'Grandma soup');
  expect(
    await screen.findByText('No stored food matches. It is added as typed.'),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(posts(sent)).toHaveLength(1));
  expect(at(posts(sent), 0).body).toEqual({ name: 'Grandma soup', servings: 1 });
});

test('the servings stepper moves by half a serving and stops at the lowest', async () => {
  serve();
  renderWithQuery(<MealCard date={date} />);
  await openPanel();
  const amount = screen.getByLabelText('Amount');
  fireEvent.click(screen.getByRole('button', { name: 'Increase amount' }));
  expect(amount).toHaveValue('1.5');
  fireEvent.click(screen.getByRole('button', { name: 'Decrease amount' }));
  fireEvent.click(screen.getByRole('button', { name: 'Decrease amount' }));
  expect(amount).toHaveValue('0.5');
  expect(screen.getByRole('button', { name: 'Decrease amount' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
});
