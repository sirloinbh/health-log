import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { ChecksCard } from './checks';
import { toast } from './components/ui/sonner';
import { findLive } from './test/live';
import { renderWithQuery } from './test/query';

/** Whether a save (PUT) has gone out, for a test that must land it after it is sent. */
const saveSent = (fetchMock: { mock: { calls: unknown[][] } }) =>
  fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'PUT');

const date = '2026-11-04';
type Rate = { days: number; yes: number };
type DietRate = Rate & { normal?: number; overate?: number };
const noRate: Rate = { days: 0, yes: 0 };
const noSleep = { days: 0, yes: 0, normal: 0, short: 0 };
const dayOf = (
  record: unknown,
  dietRate: DietRate = noRate,
  sleep: Record<string, number> = noSleep,
) => {
  const diet = { normal: 0, overate: 0, ...dietRate };
  const water = { normal: 0, little: 0, ...noRate };
  return {
    record,
    week: {
      from: '2026-11-02',
      to: '2026-11-08',
      diet,
      water,
      smoked: noRate,
      drank: noRate,
      sugar: noRate,
      sleep,
    },
    month: {
      from: '2026-11-01',
      to: '2026-11-30',
      diet,
      water,
      smoked: noRate,
      drank: noRate,
      sugar: noRate,
      sleep,
    },
  };
};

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

const request = (fetchMock: ReturnType<typeof server>, call: number) => {
  const [url, init] = fetchMock.mock.calls[call] as unknown as [string, RequestInit | undefined];
  return {
    url,
    method: init?.method ?? 'GET',
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
  };
};

const group = (name: string) => screen.getByRole('group', { name });

test('a day with no check starts with both questions unchecked and no rate', async () => {
  const fetchMock = server({ body: dayOf(null) });
  renderWithQuery(<ChecksCard date={date} />);
  const diet = await screen.findByRole('group', { name: 'How was your diet?' });
  expect(within(diet).getByRole('button', { name: 'Not checked' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(
    within(group('How was your sleep?')).getByRole('button', { name: 'Not checked' }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(request(fetchMock, 0).url).toBe(`/api/checks/${date}`);
  const week = screen.getByRole('region', { name: 'This week' });
  expect(within(week).getByText('Nov 2 – Nov 8')).toBeInTheDocument();
  expect(within(week).getByText('Diet: No records')).toBeInTheDocument();
  expect(within(week).getByText('Sleep: No records')).toBeInTheDocument();
});

test('one answered question is sent with the other left unchecked, not as a no', async () => {
  const saved = {
    date,
    dietLevel: 'kept',
    waterLevel: null,
    smoked: null,
    drank: null,
    muchSugar: null,
    sleepLevel: null,
    mood: null,
    energy: null,
    stress: null,
    memo: null,
  };
  const fetchMock = server({ body: dayOf(null) }, { body: dayOf(saved, { days: 1, yes: 1 }) });
  renderWithQuery(<ChecksCard date={date} />);
  fireEvent.click(
    within(await screen.findByRole('group', { name: 'How was your diet?' })).getByRole('button', {
      name: 'Kept',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  // The form closes once the save is back; the view shows the answers.
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument(),
  );
  expect(screen.getByText('Kept')).toBeInTheDocument();
  expect(screen.getAllByText('Not checked')).toHaveLength(5);
  expect(request(fetchMock, 1)).toEqual({
    url: `/api/checks/${date}`,
    method: 'PUT',
    body: {
      dietLevel: 'kept',
      waterLevel: null,
      smoked: null,
      drank: null,
      muchSugar: null,
      sleepLevel: null,
      mood: null,
      energy: null,
      stress: null,
      memo: null,
    },
  });
  const week = screen.getByRole('region', { name: 'This week' });
  expect(within(week).getByText('Diet: Kept 1, Normal 0, Overate 0 of 1 day')).toBeInTheDocument();
  expect(within(week).getByText('Sleep: No records')).toBeInTheDocument();
});

test('no answers and a memo are saved as they are, the memo trimmed', async () => {
  const saved = { date, dietLevel: 'overate', sleepLevel: 'short', memo: '야근' };
  const fetchMock = server(
    { body: dayOf(null) },
    {
      body: dayOf(saved, { days: 1, yes: 0, overate: 1 }, { days: 1, yes: 0, normal: 0, short: 1 }),
    },
  );
  renderWithQuery(<ChecksCard date={date} />);
  fireEvent.click(
    within(await screen.findByRole('group', { name: 'How was your diet?' })).getByRole('button', {
      name: 'Overate',
    }),
  );
  fireEvent.click(
    within(group('How was your sleep?')).getByRole('button', { name: 'Slept little' }),
  );
  fireEvent.change(screen.getByLabelText('Note'), { target: { value: '  야근  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('야근')).toBeInTheDocument();
  expect(screen.getByText('Overate')).toBeInTheDocument();
  expect(screen.getByText('Slept little')).toBeInTheDocument();
  expect(request(fetchMock, 1).body).toEqual({
    dietLevel: 'overate',
    waterLevel: null,
    smoked: null,
    drank: null,
    muchSugar: null,
    sleepLevel: 'short',
    mood: null,
    energy: null,
    stress: null,
    memo: '야근',
  });
  expect(
    within(screen.getByRole('region', { name: 'This week' })).getByText(
      'Diet: Kept 0, Normal 0, Overate 1 of 1 day',
    ),
  ).toBeInTheDocument();
});

test('nothing checked and no memo is refused before anything is sent', async () => {
  const fetchMock = server({ body: dayOf(null) });
  renderWithQuery(<ChecksCard date={date} />);
  fireEvent.change(await screen.findByLabelText('Note'), { target: { value: '   ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await findLive('alert')).toHaveTextContent('Enter at least one check, score or note');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('a saved day opens its own answers for editing, and an answer can be taken back', async () => {
  const record = { date, dietLevel: 'kept', sleepLevel: 'short', memo: 'Note' };
  const fetchMock = server(
    { body: dayOf(record, { days: 1, yes: 1 }, { days: 1, yes: 0, normal: 0, short: 1 }) },
    { body: dayOf({ ...record, sleepLevel: null }, { days: 1, yes: 1 }) },
  );
  renderWithQuery(<ChecksCard date={date} />);
  expect(await screen.findByText('Kept')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  expect(within(group('How was your diet?')).getByRole('button', { name: 'Kept' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(
    within(group('How was your sleep?')).getByRole('button', { name: 'Slept little' }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByLabelText('Note')).toHaveValue('Note');
  fireEvent.click(
    within(group('How was your sleep?')).getByRole('button', { name: 'Not checked' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument(),
  );
  expect(request(fetchMock, 1).body).toEqual({
    dietLevel: 'kept',
    waterLevel: null,
    smoked: null,
    drank: null,
    muchSugar: null,
    sleepLevel: null,
    mood: null,
    energy: null,
    stress: null,
    memo: 'Note',
  });
  await waitFor(() => expect(screen.getByText('Daily check').parentElement).toHaveFocus());
});

test('cancelling an edit keeps the saved answers', async () => {
  server({
    body: dayOf({
      date,
      dietLevel: 'kept',
      waterLevel: null,
      smoked: null,
      drank: null,
      muchSugar: null,
      sleepLevel: null,
      mood: null,
      energy: null,
      stress: null,
      memo: null,
    }),
  });
  renderWithQuery(<ChecksCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  fireEvent.click(within(group('How was your diet?')).getByRole('button', { name: 'Overate' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByText('Kept')).toBeInTheDocument();
});

test('deleting asks first, then reloads the rates without the day', async () => {
  const fetchMock = server(
    {
      body: dayOf(
        {
          date,
          dietLevel: 'kept',
          waterLevel: null,
          smoked: null,
          drank: null,
          muchSugar: null,
          sleepLevel: null,
          mood: null,
          energy: null,
          stress: null,
          memo: null,
        },
        { days: 1, yes: 1 },
      ),
    },
    { status: 204 },
    { body: dayOf(null) },
  );
  renderWithQuery(<ChecksCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this daily check?' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

  expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
  expect(request(fetchMock, 1)).toEqual({
    url: `/api/checks/${date}`,
    method: 'DELETE',
    body: undefined,
  });
  expect(request(fetchMock, 2).method).toBe('GET');
  expect(
    within(screen.getByRole('region', { name: 'This week' })).getByText('Diet: No records'),
  ).toBeInTheDocument();
});

test('a server refusal is shown and the answers stay', async () => {
  server(
    { body: dayOf(null) },
    { status: 400, body: { error: 'The note must be 200 characters or fewer' } },
  );
  renderWithQuery(<ChecksCard date={date} />);
  fireEvent.click(
    within(await screen.findByRole('group', { name: 'How was your diet?' })).getByRole('button', {
      name: 'Kept',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await findLive('alert')).toHaveTextContent('200 characters or fewer');
  expect(within(group('How was your diet?')).getByRole('button', { name: 'Kept' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.getByRole('button', { name: 'Save' })).not.toHaveAttribute('aria-disabled');
});

test('a failed load can be tried again', async () => {
  server({ status: 500, body: { error: 'Server error occurred' } }, { body: dayOf(null) });
  renderWithQuery(<ChecksCard date={date} />);
  expect(await findLive('alert')).toHaveTextContent('Server error occurred');
  expect(screen.queryByRole('region', { name: 'This week' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('group', { name: 'How was your diet?' })).toBeInTheDocument();
});

test('while saving, the answers and the memo cannot change under the save', async () => {
  let finish = (_response: Response) => {};
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init?: RequestInit) =>
      init?.method === 'PUT'
        ? new Promise((resolve) => (finish = resolve))
        : Promise.resolve(new Response(JSON.stringify(dayOf(null)))),
    ),
  );
  renderWithQuery(<ChecksCard date={date} />);
  const diet = await screen.findByRole('group', { name: 'How was your diet?' });
  fireEvent.click(within(diet).getByRole('button', { name: 'Kept' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(within(diet).getByRole('button', { name: 'Overate' })).toBeDisabled());
  expect(screen.getByLabelText('Note')).toHaveAttribute('readonly');
  finish(new Response(JSON.stringify({ error: 'Server error occurred' }), { status: 500 }));
  expect(await findLive('alert')).toHaveTextContent('Server error occurred');
  expect(within(diet).getByRole('button', { name: 'Overate' })).toBeEnabled();
  expect(screen.getByLabelText('Note')).not.toHaveAttribute('readonly');
});

test('the memo field has no length hint and no maxLength', async () => {
  server({ body: dayOf(null) });
  renderWithQuery(<ChecksCard date={date} />);
  const memo = await screen.findByLabelText('Note');
  expect(memo).not.toHaveAccessibleDescription();
  // A maxLength would count an emoji twice and stop typing at 100 of them.
  expect(memo).not.toHaveAttribute('maxLength');
});

test('200 emoji are sent as the hint says, and one more is refused before sending', async () => {
  const memo = '🍙'.repeat(200);
  const fetchMock = server(
    { body: dayOf(null) },
    { body: dayOf({ date, dietLevel: null, sleepLevel: null, memo }) },
  );
  renderWithQuery(<ChecksCard date={date} />);
  const field = await screen.findByLabelText('Note');

  fireEvent.change(field, { target: { value: memo + '🍙' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await findLive('alert')).toHaveTextContent('The note must be 200 characters or fewer');
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fireEvent.change(field, { target: { value: memo } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(request(fetchMock, 1).body).toEqual({
    dietLevel: null,
    waterLevel: null,
    smoked: null,
    drank: null,
    muchSugar: null,
    sleepLevel: null,
    mood: null,
    energy: null,
    stress: null,
    memo,
  });
});

test('a save that fails after leaving the day still says so', async () => {
  const shown = vi.spyOn(toast, 'error');
  let failSave = (_response: Response) => {};
  const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
    init?.method === 'PUT'
      ? new Promise((resolve) => (failSave = resolve))
      : Promise.resolve(new Response(JSON.stringify(dayOf(null)))),
  );
  vi.stubGlobal('fetch', fetchMock);
  const { unmount } = renderWithQuery(<ChecksCard date={date} />);
  fireEvent.click(
    within(await screen.findByRole('group', { name: 'How was your diet?' })).getByRole('button', {
      name: 'Kept',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  unmount();
  // React Query sends the save a moment after the click.
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

  failSave(new Response(JSON.stringify({ error: 'Server error occurred' }), { status: 500 }));
  await waitFor(() =>
    expect(shown).toHaveBeenCalledWith(
      `Could not save the daily check for ${date}: Server error occurred`,
    ),
  );
});

test('pressing Enter in the memo keeps the focus there when the save fails', async () => {
  server({ body: dayOf(null) }, { status: 500, body: { error: 'Server error occurred' } });
  renderWithQuery(<ChecksCard date={date} />);
  const memo = await screen.findByLabelText('Note');
  fireEvent.change(memo, { target: { value: 'Note' } });
  memo.focus();
  fireEvent.submit(memo.closest('form')!);
  expect(await findLive('alert')).toHaveTextContent('Server error occurred');
  expect(memo).toHaveFocus();
});

test('coming back while a save is on its way shows the saved check, not a blank form', async () => {
  const check = { date, dietLevel: null, sleepLevel: null, memo: '야식 참음' };
  let saved = false;
  let finishSave = () => {};
  const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      return new Promise<Response>((resolve) => {
        finishSave = () => {
          saved = true;
          resolve(new Response(JSON.stringify(dayOf(check))));
        };
      });
    }
    return Promise.resolve(new Response(JSON.stringify(dayOf(saved ? check : null))));
  });
  vi.stubGlobal('fetch', fetchMock);
  const first = renderWithQuery(<ChecksCard date={date} />);
  fireEvent.change(await screen.findByLabelText('Note'), { target: { value: '야식 참음' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  first.unmount();
  renderWithQuery(<ChecksCard date={date} />);

  // The save is on its way (it is sent a moment after the press).
  await waitFor(() => expect(saveSent(fetchMock)).toBe(true));
  // Only the first card has read; the second waits for the save.
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(screen.queryByLabelText('Note')).not.toBeInTheDocument();
  finishSave();
  expect(await screen.findByText('야식 참음')).toBeInTheDocument();
  // The first card's read and the save: the save's own answer is the record, so the day is not read
  // again (#220).
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(screen.queryByLabelText('Note')).not.toBeInTheDocument();
});

test('a failed delete says why and keeps the check and the dialog', async () => {
  const shown = vi.spyOn(toast, 'error');
  server(
    { body: dayOf({ date, dietLevel: 'kept', sleepLevel: null, memo: '야식 참음' }) },
    { status: 500, body: { error: 'Server error occurred' } },
  );
  renderWithQuery(<ChecksCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' });
  fireEvent.click(confirm);
  await waitFor(() => expect(confirm).toBeEnabled());
  expect(shown).toHaveBeenCalledWith('Server error occurred');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByText('야식 참음')).toBeInTheDocument();
  shown.mockRestore();
});

test('trying again moves focus to the card, as the button it was on goes away', async () => {
  server({ status: 500, body: { error: 'Server error occurred' } }, { body: dayOf(null) });
  renderWithQuery(<ChecksCard date={date} />);
  const again = await screen.findByRole('button', { name: 'Try again' });
  again.focus();
  fireEvent.click(again);
  expect(await screen.findByRole('group', { name: 'How was your diet?' })).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole('heading', { name: 'Daily check' }).parentElement).toHaveFocus(),
  );
});

test('a retry cannot be started twice, so no older answer can land after a newer one', async () => {
  const finishers: ((response: Response) => void)[] = [];
  const fetchMock = server({ status: 500, body: { error: 'Server error occurred' } });
  renderWithQuery(<ChecksCard date={date} />);
  const again = await screen.findByRole('button', { name: 'Try again' });
  fetchMock.mockImplementation(() => new Promise<Response>((resolve) => finishers.push(resolve)));
  const before = fetchMock.mock.calls.length;
  fireEvent.click(again);
  fireEvent.click(again);
  // The button goes with the first press; the second reaches nothing.
  await waitFor(() => expect(again).not.toBeInTheDocument());
  expect(fetchMock.mock.calls.length - before).toBe(1);
  for (const finish of finishers) {
    finish(new Response(JSON.stringify({ error: 'x' }), { status: 500 }));
  }
  // Settles before the test ends, so nothing updates the card afterwards.
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
});

test('scores are picked per item, saved and shown, and Not rated takes one back', async () => {
  const saved = {
    date,
    dietLevel: null,
    waterLevel: null,
    smoked: null,
    drank: null,
    muchSugar: null,
    sleepLevel: null,
    mood: 4,
    energy: null,
    stress: 2,
    memo: null,
  };
  const fetchMock = server({ body: dayOf(null) }, { body: dayOf(saved) });
  renderWithQuery(<ChecksCard date={date} />);
  const mood = await screen.findByRole('group', { name: 'How was your mood?' });
  expect(within(mood).getByRole('button', { name: 'Not rated' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Labels say the scale ends for screen readers.
  expect(within(mood).getByRole('button', { name: '1 of 5, Low' })).toBeInTheDocument();
  expect(within(mood).getByRole('button', { name: '5 of 5, High' })).toBeInTheDocument();
  fireEvent.click(within(mood).getByRole('button', { name: '3 of 5' }));
  expect(within(mood).getByRole('button', { name: '3 of 5' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  fireEvent.click(within(mood).getByRole('button', { name: 'Not rated' }));
  fireEvent.click(within(mood).getByRole('button', { name: '4 of 5' }));
  fireEvent.click(within(group('How stressed were you?')).getByRole('button', { name: '2 of 5' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('4 of 5')).toBeInTheDocument();
  expect(screen.getByText('2 of 5')).toBeInTheDocument();
  expect(screen.getByText('Not rated')).toBeInTheDocument();
  expect(request(fetchMock, 1).body).toEqual({
    dietLevel: null,
    waterLevel: null,
    smoked: null,
    drank: null,
    muchSugar: null,
    sleepLevel: null,
    mood: 4,
    energy: null,
    stress: 2,
    memo: null,
  });
});

test('a day with only a score can be saved', async () => {
  const saved = {
    date,
    dietLevel: null,
    waterLevel: null,
    smoked: null,
    drank: null,
    muchSugar: null,
    sleepLevel: null,
    mood: null,
    energy: 5,
    stress: null,
    memo: null,
  };
  const fetchMock = server({ body: dayOf(null) }, { body: dayOf(saved) });
  renderWithQuery(<ChecksCard date={date} />);
  fireEvent.click(
    within(await screen.findByRole('group', { name: 'How was your energy?' })).getByRole('button', {
      name: '5 of 5, High',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('5 of 5')).toBeInTheDocument();
  expect(request(fetchMock, 1).body).toMatchObject({ energy: 5, mood: null });
});

test('water is chosen in three levels and sent with the other answers', async () => {
  const saved = { date, dietLevel: null, waterLevel: 'little', sleepLevel: null, memo: null };
  const fetchMock = server(
    { body: dayOf(null) },
    {
      body: {
        ...dayOf(saved),
        week: { ...dayOf(saved).week, water: { days: 1, yes: 0, normal: 0, little: 1 } },
      },
    },
  );
  renderWithQuery(<ChecksCard date={date} />);
  const water = await screen.findByRole('group', { name: 'How was your water?' });
  expect(
    within(water)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Not checked', 'Enough', 'Normal', 'Little']);
  fireEvent.click(within(water).getByRole('button', { name: 'Little' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument(),
  );
  expect(screen.getByText('Little')).toBeInTheDocument();
  expect(request(fetchMock, 1).body).toMatchObject({ dietLevel: null, waterLevel: 'little' });
  expect(
    within(screen.getByRole('region', { name: 'This week' })).getByText(
      'Water: Enough 0, Normal 0, Little 1 of 1 day',
    ),
  ).toBeInTheDocument();
});

test('smoking, alcohol and sugar are yes/no answers sent with the others', async () => {
  const saved = {
    date,
    dietLevel: null,
    waterLevel: null,
    smoked: false,
    drank: true,
    muchSugar: true,
    sleepLevel: null,
    memo: null,
  };
  const fetchMock = server({ body: dayOf(null) }, { body: dayOf(saved) });
  renderWithQuery(<ChecksCard date={date} />);
  const choose = async (question: string, answer: string) =>
    fireEvent.click(
      within(await screen.findByRole('group', { name: question })).getByRole('button', {
        name: answer,
      }),
    );
  await choose('Did you smoke today?', 'No');
  await choose('Did you drink alcohol today?', 'Yes');
  await choose('Did you eat a lot of sugar today?', 'Yes');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument(),
  );
  expect(request(fetchMock, 1).body).toMatchObject({
    smoked: false,
    drank: true,
    muchSugar: true,
  });
  expect(screen.getByText('Lots of sugar')).toBeInTheDocument();
});
