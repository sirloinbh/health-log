import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import { GoalsCard, GoalsSettings } from './goals';
import { SleepCard } from './sleep';
import { answered, nextTask } from './test/answered';
import { renderWithQuery, write } from './test/query';

const date = '2026-11-04';
const week = { from: '2026-11-02', to: '2026-11-08' };
const from = '2026-11-01';

type Reply = { status?: number; body?: unknown };

// Answers in order, so a test states exactly what the server said to each request.
const server = (...replies: Reply[]) => {
  const fetchMock = vi.fn(() => {
    const { status = 200, body } = replies.shift() ?? {};
    return Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), { status }),
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

/** Answers a request that was left waiting, and hands back the answer for `answered`. */
const answer = (resolve: (response: Response) => void, body: unknown) => {
  const response = new Response(JSON.stringify(body));
  resolve(response);
  return response;
};

/** Writes 'read' to the returned log at each request, in order with what the test writes there. */
const logReads = (fetchMock: ReturnType<typeof server>) => {
  const log: string[] = [];
  const reply = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(() => {
    log.push('read');
    return reply();
  });
  return log;
};

const request = (fetchMock: ReturnType<typeof server>, call: number) => {
  const [url, init] = fetchMock.mock.calls[call] as unknown as [string, RequestInit | undefined];
  return {
    url,
    method: init?.method ?? 'GET',
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
  };
};

const meals = (entries: number, total: number | null, missing = 0) => ({
  entries,
  total,
  missing,
});

const dayOf = (overrides: Record<string, unknown> = {}, checks: unknown = null) => ({
  date,
  items: [
    { item: 'calories', goal: null, status: null, actual: meals(0, null) },
    { item: 'protein', goal: null, status: null, actual: meals(0, null) },
    { item: 'sleep', goal: null, status: null, actual: { minutes: null } },
    {
      item: 'sober_days',
      goal: null,
      status: null,
      actual: { ...week, recordedDays: 0, soberDays: 0 },
    },
    { item: 'last_meal', goal: null, status: null, actual: { slots: [] } },
  ].map((entry) => ({ ...entry, ...(overrides[entry.item] as object) })),
  checks,
});

const renderCard = () =>
  renderWithQuery(
    <MemoryRouter>
      <GoalsCard date={date} />
    </MemoryRouter>,
  );

// #279: the goal row reads "1,235kcal" like the meal card, not "1,234.5kcal".
test('a fractional calorie day is rounded and grouped on the goal row', async () => {
  server({
    body: dayOf({
      calories: { goal: { from, target: 2000 }, status: 'met', actual: meals(3, 1234.5) },
    }),
  });
  renderCard();
  const diet = await screen.findByRole('region', { name: 'Diet' });
  expect(within(diet).getByText('1,235kcal · Goal: Up to 2,000kcal a day')).toBeInTheDocument();
  expect(within(diet).queryByText(/1,234\.5/)).not.toBeInTheDocument();
});

test('each goal shows its verdict beside the day check of the same kind', async () => {
  const fetchMock = server({
    body: dayOf(
      {
        calories: { goal: { from, target: 2000 }, status: 'met', actual: meals(3, 1850) },
        protein: { goal: { from, target: 100 }, status: 'missed', actual: meals(3, 80) },
        sleep: { goal: { from, target: 420 }, status: 'none' },
      },
      { dietLevel: 'overate', sleepGood: null },
    ),
  });
  renderCard();

  const diet = await screen.findByRole('region', { name: 'Diet' });
  expect(request(fetchMock, 0).url).toBe(`/api/goals/days/${date}`);
  expect(within(diet).getByText('Met')).toBeInTheDocument();
  expect(within(diet).getByText('1,850kcal · Goal: Up to 2,000kcal a day')).toBeInTheDocument();
  expect(within(diet).getByText('Missed')).toBeInTheDocument();
  expect(within(diet).getByText('80g · Goal: At least 100g a day')).toBeInTheDocument();
  // The person's own answer sits next to the automatic one, and can disagree with it.
  expect(within(diet).getByText('Overate')).toBeInTheDocument();

  // No sleep recorded is "No records", not a miss.
  const sleep = screen.getByRole('region', { name: 'Sleep' });
  expect(within(sleep).getByText('No records')).toBeInTheDocument();
  expect(within(sleep).queryByText('Missed')).not.toBeInTheDocument();
  expect(within(sleep).getByText('Not checked')).toBeInTheDocument();

  const sober = screen.getByRole('region', { name: 'Alcohol-free' });
  expect(within(sober).getByText('No goal')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Set goals in Settings' })).not.toBeInTheDocument();
});

test('a held verdict says why', async () => {
  server({
    body: dayOf({
      protein: { goal: { from, target: 100 }, status: 'unknown', actual: meals(2, 40, 1) },
      sober_days: {
        goal: { from, target: 5 },
        status: 'unknown',
        actual: { ...week, recordedDays: 2, soberDays: 1 },
      },
    }),
  });
  renderCard();
  const diet = await screen.findByRole('region', { name: 'Diet' });
  expect(within(diet).getByText('Undetermined')).toBeInTheDocument();
  expect(
    within(diet).getByText('Some foods have unknown values, so it cannot be judged'),
  ).toBeInTheDocument();
  const sober = screen.getByRole('region', { name: 'Alcohol-free' });
  expect(
    within(sober).getByText(
      'This week (Nov 2 – Nov 8): 1 alcohol-free day / 2 days recorded · Goal: At least 5 alcohol-free days a week',
    ),
  ).toBeInTheDocument();
  expect(within(sober).getByText('It depends on days not recorded yet')).toBeInTheDocument();
});

test('with no goal at all the card points to the settings', async () => {
  server({ body: dayOf() });
  renderCard();
  expect(await screen.findByRole('link', { name: 'Set goals in Settings' })).toHaveAttribute(
    'href',
    '/settings',
  );
});

test('the verdicts can be asked again after records change elsewhere', async () => {
  const fetchMock = server(
    { body: dayOf() },
    {
      body: dayOf({
        calories: { goal: { from, target: 2000 }, status: 'missed', actual: meals(1, 2500) },
      }),
    },
  );
  renderCard();
  fireEvent.click(await screen.findByRole('button', { name: 'Re-judge' }));
  expect(await screen.findByText('Missed')).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test('a failed load can be tried again', async () => {
  server({ status: 500, body: { error: 'Server error' } }, { body: dayOf() });
  renderCard();
  expect(await screen.findByText('Server error')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('region', { name: 'Diet' })).toBeInTheDocument();
});

// Today and its week as the server would answer them: 2026-11-06 is a Friday.
const goalsOf = (current: Record<string, unknown> = {}, history: unknown[] = []) => ({
  today: '2026-11-06',
  week: { from: '2026-11-02', to: '2026-11-08' },
  current: { calories: null, protein: null, sleep: null, sober_days: null, ...current },
  history,
});

test('the sober card shows the goal this week is judged by, and a change later this week is not "to come"', async () => {
  // Today is Friday; the sober change from Saturday already judges this week, a daily one does not.
  const goals = goalsOf(
    { protein: { from, target: 100 }, sober_days: { from: '2026-11-07', target: 6 } },
    [
      { item: 'protein', from: '2026-11-07', target: 120 },
      { item: 'protein', from, target: 100 },
      { item: 'sober_days', from: '2026-11-09', target: 7 },
      { item: 'sober_days', from: '2026-11-07', target: 6 },
      { item: 'sober_days', from, target: 5 },
    ],
  );
  server({ body: goals });
  renderWithQuery(<GoalsSettings />);
  await screen.findByRole('heading', { name: 'Alcohol-free' });
  expect(
    within(cardOf('Alcohol-free')).getByText(
      "This week's goal (Nov 2 – Nov 8): At least 6 alcohol-free days a week (from 2026-11-07)",
    ),
  ).toBeInTheDocument();
  const sober = screen.getByRole('region', { name: 'Alcohol-free goal changes' });
  expect(
    within(sober.querySelector('li') as HTMLElement).getByText('(upcoming)'),
  ).toBeInTheDocument();
  expect(within(sober).getAllByText('(upcoming)')).toHaveLength(1);
  // The daily goal from Saturday is still to come.
  const protein = screen.getByRole('region', { name: 'Protein goal changes' });
  expect(within(protein).getAllByText('(upcoming)')).toHaveLength(1);
  expect(
    within(cardOf('Protein')).getByText('Current goal: At least 100g a day (from 2026-11-01)'),
  ).toBeInTheDocument();
});

const cardOf = (title: string) =>
  screen.getByRole('heading', { name: title }).closest('[data-slot="card"]') as HTMLElement;

// #328: no eating after a set time.
test('a last meal goal is typed as a clock time and sent in minutes from midnight', async () => {
  const saved = goalsOf({ last_meal: { from: '2026-11-03', target: 1260 } }, [
    { item: 'last_meal', from: '2026-11-03', target: 1260 },
  ]);
  const fetchMock = server({ body: goalsOf() }, { body: saved });
  renderWithQuery(<GoalsSettings />);
  await screen.findByRole('heading', { name: 'Last meal' });
  const card = cardOf('Last meal');
  expect(within(card).getByText('Current goal: not set')).toBeInTheDocument();
  fireEvent.change(within(card).getByLabelText('No eating after'), { target: { value: '21:00' } });
  fireEvent.change(within(card).getByLabelText('Start date'), { target: { value: '2026-11-03' } });
  fireEvent.click(within(card).getByRole('button', { name: 'Save' }));

  await waitFor(() =>
    expect(
      within(cardOf('Last meal')).getByText(
        'Current goal: No eating after 21:00 (from 2026-11-03)',
      ),
    ).toBeInTheDocument(),
  );
  expect(request(fetchMock, 1)).toEqual({
    url: '/api/goals/last_meal',
    method: 'PUT',
    body: { from: '2026-11-03', target: 1260 },
  });
  expect(within(cardOf('Last meal')).getByLabelText('No eating after')).toHaveValue('21:00');
});

test('a last meal goal without a time is refused before sending', async () => {
  const fetchMock = server({ body: goalsOf() });
  renderWithQuery(<GoalsSettings />);
  await screen.findByRole('heading', { name: 'Last meal' });
  fireEvent.click(within(cardOf('Last meal')).getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('No eating after: enter a time as HH:MM')).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('the day card says which meal slots have a time, and why a day is undetermined', async () => {
  server({
    body: dayOf({
      last_meal: {
        goal: { from, target: 1260 },
        status: 'unknown',
        actual: {
          slots: [
            { meal: 'dinner', time: 1140 },
            { meal: 'snack', time: null },
          ],
        },
      },
    }),
  });
  renderCard();
  const card = await screen.findByRole('region', { name: 'Eating time' });
  expect(within(card).getByText('Undetermined')).toBeInTheDocument();
  expect(
    within(card).getByText('Dinner 19:00, Snack has no time · Goal: No eating after 21:00'),
  ).toBeInTheDocument();
  expect(
    within(card).getByText('A meal has no time recorded, so it cannot be judged'),
  ).toBeInTheDocument();
});

test('a sleep goal is typed in hours and minutes and sent in minutes from the chosen date', async () => {
  const saved = goalsOf({ sleep: { from: '2026-11-03', target: 430 } }, [
    { item: 'sleep', from: '2026-11-03', target: 430 },
  ]);
  const fetchMock = server({ body: goalsOf() }, { body: saved });
  renderWithQuery(<GoalsSettings />);
  await screen.findByRole('heading', { name: 'Sleep' });
  const sleep = cardOf('Sleep');
  expect(within(sleep).getByText('Current goal: not set')).toBeInTheDocument();
  // #359: both visible labels are capitalised; the fields keep their full accessible names.
  expect(within(sleep).getByText('Hours')).toBeInTheDocument();
  expect(within(sleep).getByText('Minutes')).toBeInTheDocument();
  // The start date begins at the server's today.
  expect(within(sleep).getByLabelText('Start date')).toHaveValue('2026-11-06');
  fireEvent.change(within(sleep).getByLabelText('Daily sleep time (hours)'), {
    target: { value: '7' },
  });
  fireEvent.change(within(sleep).getByLabelText('Daily sleep time (minutes)'), {
    target: { value: '10' },
  });
  fireEvent.change(within(sleep).getByLabelText('Start date'), {
    target: { value: '2026-11-03' },
  });
  fireEvent.click(within(sleep).getByRole('button', { name: 'Save' }));

  await waitFor(() =>
    expect(
      within(cardOf('Sleep')).getByText('Current goal: At least 7 h 10 min (from 2026-11-03)'),
    ).toBeInTheDocument(),
  );
  expect(request(fetchMock, 1)).toEqual({
    url: '/api/goals/sleep',
    method: 'PUT',
    body: { from: '2026-11-03', target: 430 },
  });
  // The form is refilled from what was saved.
  expect(within(cardOf('Sleep')).getByLabelText('Daily sleep time (hours)')).toHaveValue('7');
  expect(within(cardOf('Sleep')).getByLabelText('Daily sleep time (minutes)')).toHaveValue('10');
  // The refilled form has a new Save button, so focus goes to the card's title instead of the page.
  await waitFor(() =>
    expect(document.activeElement).toBe(
      within(cardOf('Sleep')).getByRole('heading', { name: 'Sleep' }).parentElement,
    ),
  );
});

test('the card reads only after a save of the same day has landed', async () => {
  const fetchMock = server({ body: dayOf() });
  const log = logReads(fetchMock);
  let land: (value: unknown) => void = () => undefined;
  // 'landed' is logged as the save settles, before the card can see it.
  const save = write(
    `/api/meals/${date}`,
    new Promise((resolve) => {
      land = resolve;
    }).then(() => log.push('landed')),
  );
  renderCard();
  // A card that did not wait would have read by the next task.
  await act(nextTask);
  land(undefined);
  await save;
  expect(await screen.findByRole('region', { name: 'Diet' })).toBeInTheDocument();
  expect(log).toEqual(['landed', 'read']);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

const over = dayOf({
  calories: { goal: { from, target: 2000 }, status: 'missed', actual: meals(2, 2300) },
});

test('a save in another card of the same day judges again without a button', async () => {
  const fetchMock = server(
    {
      body: dayOf({
        calories: { goal: { from, target: 2000 }, status: 'met', actual: meals(1, 900) },
      }),
    },
    { body: over },
  );
  renderCard();
  expect(await screen.findByText('Met')).toBeInTheDocument();
  // The meal card's save of this day.
  await write(`/api/meals/${date}`, Promise.resolve({}));
  expect(await screen.findByText('Missed')).toBeInTheDocument();
  expect(screen.getByText('2,300kcal · Goal: Up to 2,000kcal a day')).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(request(fetchMock, 1).url).toBe(`/api/goals/days/${date}`);
});

test('only saves that can change this day read again', async () => {
  // The first read, one for each of the three saves below that count, and one for the last check.
  const fetchMock = server(...Array.from({ length: 5 }, () => ({ body: dayOf() })));
  const log = logReads(fetchMock);
  renderCard();
  await screen.findByRole('region', { name: 'Diet' });
  const expected = ['read'];
  const save = async (path: string) => {
    log.push(path);
    expected.push(path);
    await write(path, Promise.resolve({}));
  };
  // Another day's meals and sleep, drinks outside this Monday-to-Sunday week, and a food edit.
  await save('/api/meals/2026-11-05');
  await save('/api/sleep/2026-11-03');
  await save('/api/habits/2026-11-09');
  await save('/api/habits/2026-11-01');
  await save('/api/foods/12');
  // Any day of this week's drinks counts toward sober days; so do this day's checks and the goals.
  // Each read is waited for before the next save, so a read that nothing should start shows up out
  // of place in the log. The last save checks that no earlier one reads again later.
  for (const path of [
    '/api/habits/2026-11-08',
    '/api/checks/2026-11-04',
    '/api/goals',
    '/api/goals',
  ]) {
    await save(path);
    expected.push('read');
    await waitFor(() => expect(log).toEqual(expected));
  }
});

test('a read started by a save is quiet; one asked for with the button says so', async () => {
  const replies: ((body: unknown) => Response)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          replies.push((body) => answer(resolve, body));
        }),
    ),
  );
  renderCard();
  await waitFor(() => expect(replies).toHaveLength(1));
  replies[0](dayOf());
  await screen.findByRole('region', { name: 'Diet' });

  await write(`/api/meals/${date}`, Promise.resolve({}));
  await waitFor(() => expect(replies).toHaveLength(2));
  // Reading, but nothing announced while the person works in the meal card.
  expect(screen.queryByRole('status', { name: 'Re-judging' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Re-judge' })).not.toHaveAttribute('aria-busy');
  // Waits for the answer on screen, so the quiet read is over before the button is pressed.
  replies[1](over);
  expect(await screen.findByText('Missed')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Re-judge' }));
  await waitFor(() => expect(replies).toHaveLength(3));
  expect(screen.getByRole('status', { name: 'Re-judging' })).toBeInTheDocument();
  replies[2](dayOf());
  await waitFor(() =>
    expect(screen.queryByRole('status', { name: 'Re-judging' })).not.toBeInTheDocument(),
  );
});

test('pressing the button during a quiet read asks again and says so', async () => {
  const replies: ((body: unknown) => Response)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          replies.push((body) => answer(resolve, body));
        }),
    ),
  );
  renderCard();
  await waitFor(() => expect(replies).toHaveLength(1));
  replies[0](dayOf());
  await screen.findByRole('region', { name: 'Diet' });
  await write(`/api/meals/${date}`, Promise.resolve({}));
  await waitFor(() => expect(replies).toHaveLength(2));

  // The quiet read is still out; the press starts its own.
  fireEvent.click(screen.getByRole('button', { name: 'Re-judge' }));
  await waitFor(() => expect(replies).toHaveLength(3));
  expect(screen.getByRole('status', { name: 'Re-judging' })).toBeInTheDocument();
  replies[2](over);
  expect(await screen.findByText('Missed')).toBeInTheDocument();
  // The quiet read's late answer is dropped.
  await answered(replies[1](dayOf()));
  expect(screen.getByText('Missed')).toBeInTheDocument();
  expect(screen.queryByRole('status', { name: 'Re-judging' })).not.toBeInTheDocument();
});

test('when reads overlap, a late answer to the older one is not shown', async () => {
  const replies: ((body: unknown) => Response)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          replies.push((body) => answer(resolve, body));
        }),
    ),
  );
  renderCard();
  await waitFor(() => expect(replies).toHaveLength(1));
  replies[0](dayOf());
  await screen.findByRole('region', { name: 'Diet' });
  // Two saves in a row start two reads.
  await write(`/api/meals/${date}`, Promise.resolve({}));
  await waitFor(() => expect(replies).toHaveLength(2));
  await write(`/api/sleep/${date}`, Promise.resolve({}));
  await waitFor(() => expect(replies).toHaveLength(3));
  replies[2](over);
  expect(await screen.findByText('Missed')).toBeInTheDocument();
  // The first save's read answers last, with what was true before the second save.
  await answered(
    replies[1](
      dayOf({
        calories: { goal: { from, target: 2000 }, status: 'met', actual: meals(1, 900) },
      }),
    ),
  );
  expect(screen.getByText('Missed')).toBeInTheDocument();
  expect(screen.queryByText('Met')).not.toBeInTheDocument();
});

test('a card that is gone stops listening', async () => {
  const fetchMock = server({ body: dayOf() }, { body: dayOf() });
  const log = logReads(fetchMock);
  const { unmount } = renderCard();
  await screen.findByRole('region', { name: 'Diet' });
  unmount();
  log.push('save');
  await write(`/api/meals/${date}`, Promise.resolve({}));
  // A new card reads once it has waited for the save, as a gone card's read would; the log shows
  // only the new card's.
  log.push('new card');
  renderCard();
  await screen.findByRole('region', { name: 'Diet' });
  expect(log).toEqual(['read', 'save', 'new card', 'read']);
});

test('a value the goal cannot take is refused before sending', async () => {
  const fetchMock = server({ body: goalsOf() });
  renderWithQuery(<GoalsSettings />);
  await screen.findByRole('heading', { name: 'Calories' });
  const calories = cardOf('Calories');
  const field = within(calories).getByLabelText('Daily calorie limit (kcal)');
  const save = within(calories).getByRole('button', { name: 'Save' });

  fireEvent.click(save);
  expect(await within(calories).findByText('Enter daily calorie limit')).toBeInTheDocument();
  fireEvent.change(field, { target: { value: '1800.5' } });
  fireEvent.click(save);
  expect(
    await within(calories).findByText('Daily calorie limit: enter a whole number'),
  ).toBeInTheDocument();
  fireEvent.change(field, { target: { value: '2천' } });
  fireEvent.click(save);
  expect(await within(calories).findByText(/enter digits only/)).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('a start date outside the days the daily page shows is refused', async () => {
  const fetchMock = server({ body: goalsOf() });
  renderWithQuery(<GoalsSettings />);
  await screen.findByRole('heading', { name: 'Protein' });
  const protein = cardOf('Protein');
  fireEvent.change(within(protein).getByLabelText('Daily protein minimum (g)'), {
    target: { value: '100' },
  });
  fireEvent.change(within(protein).getByLabelText('Start date'), {
    target: { value: '2100-01-01' },
  });
  fireEvent.click(within(protein).getByRole('button', { name: 'Save' }));
  expect(
    await within(protein).findByText('The start date must be between 2000-01-01 and 2099-12-31'),
  ).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('unreadable sleep minutes are refused, not saved as no minutes', async () => {
  const fetchMock = server({ body: goalsOf() });
  renderWithQuery(<GoalsSettings />);
  await screen.findByRole('heading', { name: 'Sleep' });
  const sleep = cardOf('Sleep');
  fireEvent.change(within(sleep).getByLabelText('Daily sleep time (hours)'), {
    target: { value: '7' },
  });
  for (const value of ['3O', '-10', '30 min']) {
    fireEvent.change(within(sleep).getByLabelText('Daily sleep time (minutes)'), {
      target: { value },
    });
    fireEvent.click(within(sleep).getByRole('button', { name: 'Save' }));
    expect(
      await within(sleep).findByText(/Daily sleep time \(minutes\): enter digits only/),
    ).toBeInTheDocument();
  }
  fireEvent.change(within(sleep).getByLabelText('Daily sleep time (minutes)'), {
    target: { value: '75' },
  });
  fireEvent.click(within(sleep).getByRole('button', { name: 'Save' }));
  expect(
    await within(sleep).findByText('Sleep time: enter minutes from 0 to 59'),
  ).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('a goal can be turned off from a date, and the change shows in its history', async () => {
  const on = goalsOf({ calories: { from, target: 2000 } }, [
    { item: 'calories', from, target: 2000 },
  ]);
  const off = goalsOf({ calories: null }, [
    { item: 'calories', from: '2026-11-06', target: null },
    { item: 'calories', from, target: 2000 },
  ]);
  const fetchMock = server({ body: on }, { body: off });
  renderWithQuery(<GoalsSettings />);
  await screen.findByRole('heading', { name: 'Calories' });
  expect(within(cardOf('Calories')).getByLabelText('Daily calorie limit (kcal)')).toHaveValue(
    '2000',
  );
  fireEvent.click(
    within(cardOf('Calories')).getByRole('button', {
      name: 'Turn the goal off from the start date',
    }),
  );

  const history = await screen.findByRole('region', { name: 'Calories goal changes' });
  await waitFor(() =>
    expect(within(history).getByText('From 2026-11-06 Goal off')).toBeInTheDocument(),
  );
  expect(within(history).getByText('From 2026-11-01 Up to 2,000kcal a day')).toBeInTheDocument();
  expect(request(fetchMock, 1).body).toEqual({ from: '2026-11-06', target: null });
});

test('a change after today is marked as coming, and one change can be deleted', async () => {
  const goals = goalsOf({ protein: { from, target: 100 } }, [
    { item: 'protein', from: '2026-12-01', target: 120 },
    { item: 'protein', from, target: 100 },
  ]);
  const fetchMock = server(
    { body: goals },
    { status: 204 },
    { body: goalsOf({ protein: { from, target: 100 } }, [{ item: 'protein', from, target: 100 }]) },
  );
  renderWithQuery(<GoalsSettings />);
  const history = await screen.findByRole('region', { name: 'Protein goal changes' });
  expect(within(history).getByText('(upcoming)')).toBeInTheDocument();
  fireEvent.click(
    within(history).getByRole('button', { name: 'Delete 2026-12-01 Protein goal change' }),
  );
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

  await waitFor(() => expect(screen.queryByText('(upcoming)')).not.toBeInTheDocument());
  expect(request(fetchMock, 1)).toEqual({
    url: '/api/goals/protein/2026-12-01',
    method: 'DELETE',
    body: undefined,
  });
  expect(request(fetchMock, 2).url).toBe('/api/goals');
  // The pressed button is gone with its row, so focus goes to the card's title.
  await waitFor(() =>
    expect(document.activeElement).toBe(
      within(cardOf('Protein')).getByRole('heading', { name: 'Protein' }).parentElement,
    ),
  );
});

test('a deleted change stays gone even if reading the goals again fails', async () => {
  const goals = goalsOf({ sleep: { from: '2026-11-05', target: 480 } }, [
    { item: 'sleep', from: '2026-11-05', target: 480 },
    { item: 'sleep', from, target: 420 },
  ]);
  server({ body: goals }, { status: 204 }, { status: 500, body: { error: 'Server error' } });
  renderWithQuery(<GoalsSettings />);
  const history = await screen.findByRole('region', { name: 'Sleep goal changes' });
  fireEvent.click(
    within(history).getByRole('button', { name: 'Delete 2026-11-05 Sleep goal change' }),
  );
  fireEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }),
  );

  expect(await screen.findByText('Server error')).toBeInTheDocument();
  expect(within(history).queryByText(/From 2026-11-05/)).not.toBeInTheDocument();
  // The goal before it holds again.
  expect(
    within(cardOf('Sleep')).getByText('Current goal: At least 7 h (from 2026-11-01)'),
  ).toBeInTheDocument();
  // #202: the read can be tried again without leaving the page, and the goals stay on screen.
  server({
    body: goalsOf({ sleep: { from, target: 420 } }, [{ item: 'sleep', from, target: 420 }]),
  });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.queryByText('Server error')).not.toBeInTheDocument());
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  expect(within(cardOf('Sleep')).getByText('From 2026-11-01 At least 7 h')).toBeInTheDocument();
  // The pressed button is gone, so focus goes to the section title.
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Goals' })),
  );
});

test('when two deletes read again out of order, the older answer does not bring a change back', async () => {
  const history = [
    { item: 'protein', from: '2026-12-01', target: 130 },
    { item: 'protein', from: '2026-11-20', target: 120 },
    { item: 'protein', from, target: 100 },
  ];
  const reads: ((body: unknown) => Response)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init?: RequestInit) => {
      // Deletes answer at once; the reads after them wait until the test answers them.
      if (init?.method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }));
      return new Promise<Response>((resolve) => {
        reads.push((body) => answer(resolve, body));
      });
    }),
  );
  renderWithQuery(<GoalsSettings />);
  await waitFor(() => expect(reads).toHaveLength(1));
  reads[0](goalsOf({ protein: { from, target: 100 } }, history));
  const changes = await screen.findByRole('region', { name: 'Protein goal changes' });

  const remove = async (day: string) => {
    fireEvent.click(
      within(changes).getByRole('button', { name: `Delete ${day} Protein goal change` }),
    );
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  };
  await remove('2026-12-01');
  await waitFor(() => expect(reads).toHaveLength(2));
  await remove('2026-11-20');
  await waitFor(() => expect(reads).toHaveLength(3));

  // The second delete's read answers first, then the first one's, from before the second delete.
  reads[2](goalsOf({ protein: { from, target: 100 } }, [history[2]]));
  await answered(reads[1](goalsOf({ protein: { from, target: 100 } }, history.slice(1))));
  expect(within(changes).queryByText(/From 2026-11-20/)).not.toBeInTheDocument();
  expect(within(changes).queryByText(/From 2026-12-01/)).not.toBeInTheDocument();
  expect(within(changes).getByText('From 2026-11-01 At least 100g a day')).toBeInTheDocument();
});

test('a save after a delete is not undone by the read the delete started', async () => {
  const history = [
    { item: 'protein', from: '2026-11-20', target: 120 },
    { item: 'protein', from, target: 100 },
  ];
  const reads: ((body: unknown) => Response)[] = [];
  const saved = goalsOf(
    { calories: { from: '2026-11-06', target: 1800 }, protein: { from, target: 100 } },
    [{ item: 'calories', from: '2026-11-06', target: 1800 }, history[1]],
  );
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }));
      if (init?.method === 'PUT') return Promise.resolve(new Response(JSON.stringify(saved)));
      return new Promise<Response>((resolve) => {
        reads.push((body) => answer(resolve, body));
      });
    }),
  );
  renderWithQuery(<GoalsSettings />);
  await waitFor(() => expect(reads).toHaveLength(1));
  reads[0](goalsOf({ protein: { from, target: 100 } }, history));
  const changes = await screen.findByRole('region', { name: 'Protein goal changes' });
  fireEvent.click(
    within(changes).getByRole('button', { name: 'Delete 2026-11-20 Protein goal change' }),
  );
  fireEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }),
  );
  await waitFor(() => expect(reads).toHaveLength(2));

  const calories = cardOf('Calories');
  fireEvent.change(within(calories).getByLabelText('Daily calorie limit (kcal)'), {
    target: { value: '1800' },
  });
  fireEvent.click(within(calories).getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(
      within(cardOf('Calories')).getByText('Current goal: Up to 1,800kcal a day (from 2026-11-06)'),
    ).toBeInTheDocument(),
  );
  // The delete's read answers after the save, without the saved calorie goal.
  await answered(reads[1](goalsOf({ protein: { from, target: 100 } }, [history[1]])));
  expect(
    within(cardOf('Calories')).getByText('Current goal: Up to 1,800kcal a day (from 2026-11-06)'),
  ).toBeInTheDocument();
});

test('deleting a sober change says it stops counting from the week of its date', async () => {
  server({
    body: goalsOf({ sober_days: { from, target: 5 }, sleep: { from, target: 420 } }, [
      { item: 'sober_days', from, target: 5 },
      { item: 'sleep', from, target: 420 },
    ]),
  });
  renderWithQuery(<GoalsSettings />);
  const sober = await screen.findByRole('region', { name: 'Alcohol-free goal changes' });
  fireEvent.click(
    within(sober).getByRole('button', { name: `Delete ${from} Alcohol-free goal change` }),
  );
  expect(
    await screen.findByText(
      'Deleting it judges weeks from the week containing that date by the previous goal.',
    ),
  ).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

  const sleep = screen.getByRole('region', { name: 'Sleep goal changes' });
  fireEvent.click(within(sleep).getByRole('button', { name: `Delete ${from} Sleep goal change` }));
  expect(
    await screen.findByText('Deleting it judges days from that date by the previous goal.'),
  ).toBeInTheDocument();
});

test('saving in a real card of the same day judges again', async () => {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const reply = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));
    if (url === `/api/sleep/${date}`) {
      return init?.method === 'PUT'
        ? reply({
            date,
            bedAt: '2026-11-03T14:30:00.000Z',
            wakeAt: '2026-11-03T22:00:00.000Z',
            durationMinutes: 450,
            source: 'manual',
          })
        : reply({ record: null });
    }
    return reply(dayOf());
  });
  vi.stubGlobal('fetch', fetchMock);
  const goalReads = () =>
    fetchMock.mock.calls.filter(([url]) => url === `/api/goals/days/${date}`).length;
  renderCard();
  renderWithQuery(<SleepCard date={date} />);
  await screen.findByRole('region', { name: 'Diet' });
  fireEvent.change(await screen.findByLabelText('Bedtime'), { target: { value: '23:30' } });
  fireEvent.change(screen.getByLabelText('Wake-up time'), { target: { value: '07:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(goalReads()).toBe(2));
});
