import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import { App } from './app';
import { ReportPage } from './report';
import { SymptomsCard } from './symptoms';
import { answered } from './test/answered';
import { at } from './test/at';
import { findLive, getLive } from './test/live';
import { renderWithQuery, testQueryClient } from './test/query';

// Without the app's one retry after a server error, so each failure a test serves shows at once.
// The dashboard lives at /dashboard; "/" is the day log (#350).
const renderApp = () => {
  if (window.location.pathname === '/') window.history.replaceState(null, '', '/dashboard');
  return render(<App queryClient={testQueryClient()} />);
};

const today = '2026-11-05';
const empty = {
  calories: { days: 0, incompleteDays: 0, average: null },
  drinking: { days: 0, drinkingDays: 0 },
  smoking: { days: 0, smokingDays: 0 },
  diet: { days: 0, yes: 0, normal: 0, overate: 0 },
  sleepGood: { days: 0, yes: 0, normal: 0, short: 0 },
};
const week = { from: '2026-11-02', to: '2026-11-08' };
const weekDays = ['02', '03', '04', '05', '06', '07', '08'].map((day) => `2026-11-${day}`);

const group = (
  days: number,
  mood: number | null,
  energy: number | null,
  stress: number | null,
) => ({
  days,
  mood: { days: mood === null ? 0 : days, average: mood },
  energy: { days: energy === null ? 0 : days, average: energy },
  stress: { days: stress === null ? 0 : days, average: stress },
});

const reportOf = (overrides: Record<string, unknown> = {}) => ({
  period: 'week',
  current: {
    ...week,
    calories: { days: 3, incompleteDays: 1, average: 1850 },
    drinking: { days: 5, drinkingDays: 2 },
    smoking: { days: 2, smokingDays: 1 },
    diet: { days: 4, yes: 3, normal: 1, overate: 0 },
    sleepGood: { days: 3, yes: 2, normal: 0, short: 1 },
  },
  previous: {
    from: '2026-10-26',
    to: '2026-11-01',
    ...empty,
    sleepGood: { days: 2, yes: 1, normal: 1, short: 0 },
    diet: { days: 2, yes: 2, normal: 0, overate: 0 },
  },
  days: weekDays.map((date, index) => ({
    date,
    calories: index < 3 ? 1800 + index * 50 : null,
    drank: index % 2 === 0,
    dietLevel: null,
    sleepLevel: index < 3 ? (['good', 'normal', 'short'] as const)[index] : null,
    weightKg: index === 0 ? 70.5 : index === 2 ? 70.1 : null,
  })),
  calorieGoal: 2000,
  sleepAfterDrinking: {
    afterDrinking: { nights: 2, good: 0, normal: 1, short: 1 },
    afterNoDrinking: { nights: 6, good: 4, normal: 2, short: 0 },
  },
  sleepAfterCaffeine: {
    none: { nights: 4, good: 3, normal: 1, short: 0 },
    low: { nights: 6, good: 3, normal: 2, short: 1 },
    high: { nights: 2, good: 0, normal: 1, short: 1 },
  },
  conditionAfter: {
    shortSleep: { with: group(4, 2.5, 3, 4.5), without: group(3, 4, 4.3, 2) },
    drinking: { with: group(3, 3, 3, 3), without: group(6, 4, 4, 2) },
    muchSugar: { with: group(0, null, null, null), without: group(5, 3.5, 3.5, 3.5) },
  },
  symptoms: { count: 0, notes: [] },
  ...overrides,
});

// The dashboard also shows what is coming up (#48).
const noReminders = { today: today, until: '2026-11-12', leadDays: 7, reminders: [] };

const serve = (report: (url: string) => Response | Promise<Response>) => {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(
      url.startsWith('/api/report')
        ? report(url)
        : url === '/api/reminders'
          ? json(noReminders)
          : new Response(JSON.stringify({ today })),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

const reportCalls = (fetchMock: ReturnType<typeof serve>) =>
  fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/api/report'));

const stat = (label: string) =>
  screen
    .getByText(label, { selector: '[data-slot="kpi-card"] div' })
    .closest<HTMLElement>('[data-slot="kpi-card"]')!;

test('the dashboard asks for this week from the server date and shows each average with its days', async () => {
  const fetchMock = serve(() => json(reportOf()));
  renderApp();
  expect(await screen.findByText('Nov 2 – Nov 8')).toBeInTheDocument();
  expect(reportCalls(fetchMock)).toEqual([`/api/report?period=week&date=${today}`]);

  expect(stat('Average daily calories')).toHaveTextContent('1,850kcal');
  expect(stat('Average daily calories')).toHaveTextContent('excludes 1 day with unknown calories');
  expect(stat('Average daily calories')).toHaveTextContent('No records last week');
  expect(stat('Days with drinking')).toHaveTextContent('2 days (40%)');
  expect(stat('Days with smoking')).toHaveTextContent('1 day (50%)');
  expect(stat('Diet kept')).toHaveTextContent('75%');
  expect(stat('Diet kept')).toHaveTextContent('4 days checked · 1 normal · 0 overate');
  expect(stat('Diet kept')).toHaveTextContent('Down: -25%p vs last week (2 days)');
  expect(stat('Slept well')).toHaveTextContent('67%');
  expect(stat('Slept well')).toHaveTextContent('3 days checked · 0 normal · 1 slept little');
  expect(stat('Slept well')).toHaveTextContent('Up: +17%p vs last week (2 days)');
  // Calories, sleep and weight lead with a trend line; the weight card shows the change since the first weighing.
  expect(within(stat('Average daily calories')).getByRole('img')).toHaveAccessibleName(
    'Calories by recorded day, week',
  );
  expect(within(stat('Slept well')).getByRole('img')).toHaveAccessibleName(
    'Sleep check by checked day, week',
  );
  expect(stat('Weight')).toHaveTextContent('70.1kg');
  expect(stat('Weight')).toHaveTextContent('-0.4 kg since the first weighing this week');
});

test('the symptom notes of the period are listed newest first with their count', async () => {
  serve(() =>
    json(
      reportOf({
        symptoms: {
          count: 3,
          notes: [
            { date: '2026-11-04', note: 'made-up cough' },
            { date: '2026-11-02', note: 'made-up headache' },
          ],
        },
      }),
    ),
  );
  renderApp();
  const list = await screen.findByRole('list', { name: 'Symptoms in this period' });
  expect(screen.getByText('3 notes in this period; the newest 2 are shown.')).toBeInTheDocument();
  expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('made-up cough');
  expect(within(list).getAllByRole('listitem')[1]).toHaveTextContent('made-up headache');
});

test('a period with no symptom notes says so', async () => {
  serve(() => json(reportOf()));
  renderApp();
  expect(await screen.findByText('No symptoms noted in this period.')).toBeInTheDocument();
});

test('a period with no record says so instead of showing zero', async () => {
  serve(() =>
    json(
      reportOf({
        current: { ...week, ...empty },
        days: weekDays.map((date) => ({
          date,
          calories: null,
          drank: null,
          dietLevel: null,
          sleepLevel: null,
          weightKg: null,
        })),
        sleepAfterDrinking: {
          afterDrinking: { nights: 0, good: 0, normal: 0, short: 0 },
          afterNoDrinking: { nights: 0, good: 0, normal: 0, short: 0 },
        },
      }),
    ),
  );
  renderApp();
  await screen.findByText('Nov 2 – Nov 8');
  for (const label of [
    'Average daily calories',
    'Days with drinking',
    'Days with smoking',
    'Diet kept',
    'Slept well',
  ]) {
    expect(stat(label)).toHaveTextContent('No records');
    expect(stat(label)).not.toHaveTextContent('0%');
  }
  // A week of gaps still draws the chart; every day reads as no record, and there is no Weight card.
  const figure = screen.getByRole('figure', { name: 'Calories' });
  expect(
    within(figure)
      .getAllByRole('cell')
      .every((cell) => cell.textContent === '—'),
  ).toBe(true);
  expect(screen.queryByText('Weight', { selector: '[data-slot="kpi-card"] div' })).toBeNull();
});

test('the drinking comparison shows how many nights each side has, and warns when few', async () => {
  serve(() => json(reportOf()));
  renderApp();
  const card = (
    await screen.findByRole('heading', { name: 'Drinking and sleep that night' })
  ).closest<HTMLElement>('[data-slot=card]')!;
  const drank = within(card).getByText('Nights after drinking').closest('div')!;
  expect(drank).toHaveTextContent('Sample: 2 nights');
  expect(drank).toHaveTextContent('Slept well 0 · Normal 1 · Slept little 1');
  expect(within(card).getByText('Nights without drinking').closest('div')!).toHaveTextContent(
    'Sample: 6 nights',
  );
  expect(within(card).getByText(/One sample has fewer than 5 nights/)).toBeInTheDocument();
});

test('enough nights on both sides drop the warning', async () => {
  serve(() =>
    json(
      reportOf({
        sleepAfterDrinking: {
          afterDrinking: { nights: 5, good: 1, normal: 2, short: 2 },
          afterNoDrinking: { nights: 9, good: 6, normal: 2, short: 1 },
        },
      }),
    ),
  );
  renderApp();
  const card = (
    await screen.findByRole('heading', { name: 'Drinking and sleep that night' })
  ).closest<HTMLElement>('[data-slot=card]')!;
  expect(within(card).queryByText(/One sample has/)).not.toBeInTheDocument();
});

test('the caffeine comparison shows three groups with their nights and sleep levels', async () => {
  serve(() => json(reportOf()));
  renderApp();
  const card = (
    await screen.findByRole('heading', { name: 'Caffeine and sleep that night' })
  ).closest<HTMLElement>('[data-slot=card]')!;
  const row = (label: string) => within(card).getByText(label).closest('div')!;
  expect(row('Nights after over 200 mg')).toHaveTextContent('Sample: 2 nights');
  expect(row('Nights after over 200 mg')).toHaveTextContent(
    'Slept well 0 · Normal 1 · Slept little 1',
  );
  expect(row('Nights after 200 mg or less')).toHaveTextContent('Sample: 6 nights');
  expect(row('Nights after 200 mg or less')).toHaveTextContent(
    'Slept well 3 · Normal 2 · Slept little 1',
  );
  expect(row('Nights without caffeine')).toHaveTextContent('Sample: 4 nights');
  expect(row('Nights without caffeine')).toHaveTextContent(
    'Slept well 3 · Normal 1 · Slept little 0',
  );
  expect(within(card).getByText(/One sample has fewer than 5 nights/)).toBeInTheDocument();
});

test('a caffeine group with no nights says no records', async () => {
  serve(() =>
    json(
      reportOf({
        sleepAfterCaffeine: {
          none: { nights: 5, good: 4, normal: 1, short: 0 },
          low: { nights: 0, good: 0, normal: 0, short: 0 },
          high: { nights: 5, good: 1, normal: 1, short: 3 },
        },
      }),
    ),
  );
  renderApp();
  const card = (
    await screen.findByRole('heading', { name: 'Caffeine and sleep that night' })
  ).closest<HTMLElement>('[data-slot=card]')!;
  expect(within(card).getByText('Nights after 200 mg or less').closest('div')!).toHaveTextContent(
    'No records',
  );
});

test('a day without a record is a gap in the chart and says so in the table', async () => {
  serve(() => json(reportOf()));
  renderApp();
  const figure = await screen.findByRole('figure', { name: 'Calories' });
  const rows = within(figure).getAllByRole('row');
  // Header, then one row per day; 11/5 has no calorie record.
  expect(rows).toHaveLength(8);
  expect(rows[4]).toHaveTextContent('11/5—');
  expect(rows[1]).toHaveTextContent('11/21,800kcal');
  // The calorie goal is the shaded range up to it.
  expect(within(figure).getByText('Calorie goal (at most)')).toBeInTheDocument();
});

test('the month and 12 weeks views add a sleep heatmap; the week view does not', async () => {
  const fetchMock = serve((url) =>
    json(
      url.includes('period=month')
        ? reportOf({
            period: 'month',
            current: { ...reportOf().current, from: '2026-11-01', to: '2026-11-30' },
          })
        : reportOf(),
    ),
  );
  renderApp();
  await screen.findByText('Nov 2 – Nov 8');
  expect(screen.queryByRole('heading', { name: 'Sleep by day' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Monthly' }));
  expect(await screen.findByRole('heading', { name: 'Sleep by day' })).toBeInTheDocument();
  expect(screen.getByText(/0 not checked · 1 slept little/)).toBeInTheDocument();
  expect(reportCalls(fetchMock).at(-1)).toContain('period=month');
});

test('switching to months and stepping back asks for those periods', async () => {
  const fetchMock = serve((url) =>
    json(
      url.includes('period=month')
        ? reportOf({
            period: 'month',
            current: { ...reportOf().current, from: '2026-11-01', to: '2026-11-30' },
          })
        : reportOf(),
    ),
  );
  renderApp();
  await screen.findByText('Nov 2 – Nov 8');
  fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
  await waitFor(() =>
    expect(reportCalls(fetchMock).at(-1)).toBe('/api/report?period=week&date=2026-10-26'),
  );
  expect(window.location.search).toBe('?period=week&date=2026-10-26');

  fireEvent.click(screen.getByRole('button', { name: 'Monthly' }));
  await waitFor(() =>
    expect(reportCalls(fetchMock).at(-1)).toBe('/api/report?period=month&date=2026-10-26'),
  );
  expect(await screen.findByText('Nov 1 – Nov 30')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Monthly' })).toHaveAttribute('aria-pressed', 'true');
});

test('moving between periods keeps the row and the pressed button focused while loading (#138)', async () => {
  // The first answer comes at once; the later ones wait to be answered by hand.
  const answers: (() => void)[] = [];
  let calls = 0;
  serve((url) =>
    ++calls === 1
      ? json(reportOf())
      : new Promise<Response>((resolve) => {
          answers.push(() =>
            resolve(
              json(
                url.includes('period=month')
                  ? reportOf({
                      period: 'month',
                      current: { ...reportOf().current, from: '2026-10-01', to: '2026-10-31' },
                    })
                  : reportOf({
                      current: { ...reportOf().current, from: '2026-10-26', to: '2026-11-01' },
                    }),
              ),
            ),
          );
        }),
  );
  renderApp();
  await screen.findByText('Nov 2 – Nov 8');

  const previous = screen.getByRole('button', { name: 'Previous week' });
  previous.focus();
  fireEvent.click(previous);
  await waitFor(() => expect(answers).toHaveLength(1));
  // While the next week is on its way the row stays, the earlier report marked busy.
  expect(previous).toBeInTheDocument();
  expect(previous).toHaveFocus();
  expect(screen.getByText('Nov 2 – Nov 8').closest('[aria-busy]')).toBeNull();
  expect(stat('Average daily calories').closest('[aria-busy="true"]')).not.toBeNull();
  at(answers, 0)();
  expect(await screen.findByText('Oct 26 – Nov 1')).toBeInTheDocument();
  expect(previous).toHaveFocus();
  expect(document.querySelector('[aria-busy="true"]')).toBeNull();

  const monthly = screen.getByRole('button', { name: 'Monthly' });
  monthly.focus();
  fireEvent.click(monthly);
  await waitFor(() => expect(answers).toHaveLength(2));
  expect(monthly).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Previous month' })).toBeInTheDocument();
  at(answers, 1)();
  expect(await screen.findByText('Oct 1 – Oct 31')).toBeInTheDocument();
  expect(monthly).toHaveFocus();
});

test('pressing a period button twice before the answer moves two periods (#138)', async () => {
  let calls = 0;
  const fetchMock = serve(() =>
    ++calls === 1 ? json(reportOf()) : new Promise<Response>(() => {}),
  );
  renderApp();
  await screen.findByText('Nov 2 – Nov 8');
  const previous = screen.getByRole('button', { name: 'Previous week' });
  fireEvent.click(previous);
  await waitFor(() => expect(window.location.search).toBe('?period=week&date=2026-10-26'));
  fireEvent.click(previous);
  await waitFor(() => expect(window.location.search).toBe('?period=week&date=2026-10-19'));
  await waitFor(() =>
    expect(reportCalls(fetchMock).at(-1)).toBe('/api/report?period=week&date=2026-10-19'),
  );
});

test('"This week" goes once the week is shown, and its focus moves to the period (#138)', async () => {
  serve((url) =>
    json(
      url.endsWith(`date=${today}`)
        ? reportOf()
        : reportOf({ current: { ...reportOf().current, from: '2026-10-26', to: '2026-11-01' } }),
    ),
  );
  window.history.replaceState(null, '', '/dashboard?period=week&date=2026-10-28');
  renderApp();
  await screen.findByText('Oct 26 – Nov 1');
  const thisWeek = screen.getByRole('button', { name: 'This week' });
  thisWeek.focus();
  fireEvent.click(thisWeek);
  const span = await screen.findByText('Nov 2 – Nov 8');
  expect(screen.queryByRole('button', { name: 'This week' })).not.toBeInTheDocument();
  await waitFor(() => expect(span).toHaveFocus());
});

test('"This week" keeps its focus while the week loads (#138 review)', async () => {
  let answer: () => void = () => {};
  serve((url) =>
    url.endsWith(`date=${today}`)
      ? new Promise<Response>((resolve) => {
          answer = () => resolve(json(reportOf()));
        })
      : json(
          reportOf({ current: { ...reportOf().current, from: '2026-10-26', to: '2026-11-01' } }),
        ),
  );
  window.history.replaceState(null, '', '/dashboard?period=week&date=2026-10-28');
  renderApp();
  await screen.findByText('Oct 26 – Nov 1');
  const thisWeek = screen.getByRole('button', { name: 'This week' });
  thisWeek.focus();
  fireEvent.click(thisWeek);
  await waitFor(() => expect(window.location.search).toBe(`?period=week&date=${today}`));
  expect(thisWeek).toBeInTheDocument();
  expect(thisWeek).toHaveFocus();
  answer();
  const span = await screen.findByText('Nov 2 – Nov 8');
  await waitFor(() => expect(span).toHaveFocus());
});

test('a move whose report fails puts focus on Try again (#138 review)', async () => {
  let calls = 0;
  serve(() => (++calls === 1 ? json(reportOf()) : json({ error: 'Server error occurred' }, 500)));
  renderApp();
  await screen.findByText('Nov 2 – Nov 8');
  const previous = screen.getByRole('button', { name: 'Previous week' });
  previous.focus();
  fireEvent.click(previous);
  const retry = await screen.findByRole('button', { name: 'Try again' });
  await waitFor(() => expect(retry).toHaveFocus());
});

test('a failed "This week" does not move focus on a later report (#138 review)', async () => {
  const month = json(
    reportOf({
      period: 'month',
      current: { ...reportOf().current, from: '2026-11-01', to: '2026-11-30' },
    }),
  );
  serve((url) =>
    url.endsWith(`date=${today}`) && url.includes('period=week')
      ? json({ error: 'Server error occurred' }, 500)
      : url.includes('period=month')
        ? month
        : json(
            reportOf({
              current: { ...reportOf().current, from: '2026-10-26', to: '2026-11-01' },
            }),
          ),
  );
  window.history.replaceState(null, '', '/dashboard?period=week&date=2026-10-28');
  renderApp();
  await screen.findByText('Oct 26 – Nov 1');
  fireEvent.click(screen.getByRole('button', { name: 'This week' }));
  await findLive('alert');
  // Pressing Monthly without focusing it, as Safari does: the month's arrival must not take focus.
  const outside = document.createElement('input');
  document.body.append(outside);
  outside.focus();
  fireEvent.click(screen.getByRole('button', { name: 'Monthly' }));
  outside.remove();
  await answered(month);
  expect(screen.getByText('Nov 1 – Nov 30')).not.toHaveFocus();
});

test('a failed report can be tried again', async () => {
  let fail = true;
  serve(() => (fail ? json({ error: 'Server error occurred' }, 500) : json(reportOf())));
  renderApp();
  expect(await findLive('alert')).toHaveTextContent('Server error occurred');
  fail = false;
  const retry = screen.getByRole('button', { name: 'Try again' });
  retry.focus();
  fireEvent.click(retry);
  const span = await screen.findByText('Nov 2 – Nov 8');
  // The button is gone, so focus moves to the period shown, not to the page (#128).
  await waitFor(() => expect(span).toHaveFocus());
});

test('a retry that fails again keeps focus on its button', async () => {
  let answer: (response: Response) => void = () => {};
  let calls = 0;
  serve(() =>
    ++calls === 1
      ? json({ error: 'Server error occurred' }, 500)
      : new Promise<Response>((resolve) => {
          answer = resolve;
        }),
  );
  renderApp();
  await findLive('alert');
  const retry = screen.getByRole('button', { name: 'Try again' });
  retry.focus();
  fireEvent.click(retry);
  // While the retry is on its way the button stays, marked busy, and keeps focus.
  await waitFor(() => expect(retry).toHaveAttribute('aria-disabled', 'true'));
  expect(retry).toHaveFocus();
  answer(json({ error: 'Server error occurred' }, 500));
  await waitFor(() => expect(retry).not.toHaveAttribute('aria-disabled'));
  expect(getLive('alert')).toHaveTextContent('Server error occurred');
  expect(retry).toHaveFocus();
});

test('a retry for a period already left does not end a newer retry (#128 review)', async () => {
  // Every report request waits until answered by hand, in order.
  const answers: ((response: Response) => void)[] = [];
  serve(
    () =>
      new Promise<Response>((resolve) => {
        answers.push(resolve);
      }),
  );
  const failure = () => json({ error: 'Server error occurred' }, 500);
  renderApp();
  await waitFor(() => expect(answers).toHaveLength(1));
  at(answers, 0)(failure());
  const weekRetry = await screen.findByRole('button', { name: 'Try again' });
  fireEvent.click(weekRetry);
  await waitFor(() => expect(answers).toHaveLength(2));

  // Months while the week's retry is on its way: that retry is over, its button is free again.
  fireEvent.click(screen.getByRole('button', { name: 'Monthly' }));
  await waitFor(() => expect(answers).toHaveLength(3));
  at(answers, 2)(failure());
  const monthRetry = await screen.findByRole('button', { name: 'Try again' });
  await waitFor(() => expect(monthRetry).not.toHaveAttribute('aria-disabled'));
  monthRetry.focus();
  fireEvent.click(monthRetry);
  await waitFor(() => expect(answers).toHaveLength(4));

  // The week's late answer must not take the month's retry button, and its focus, away.
  const late = json(reportOf());
  at(answers, 1)(late);
  await answered(late);
  expect(monthRetry).toBeInTheDocument();
  expect(monthRetry).toHaveFocus();
  at(answers, 3)(failure());
  await waitFor(() => expect(monthRetry).not.toHaveAttribute('aria-disabled'));
  expect(monthRetry).toHaveFocus();
});

test('focus moved elsewhere during a retry stays there (#128 review)', async () => {
  let answer: (response: Response) => void = () => {};
  let calls = 0;
  serve(() =>
    ++calls === 1
      ? json({ error: 'Server error occurred' }, 500)
      : new Promise<Response>((resolve) => {
          answer = resolve;
        }),
  );
  renderApp();
  const retry = await screen.findByRole('button', { name: 'Try again' });
  fireEvent.click(retry);
  await waitFor(() => expect(calls).toBe(2));
  const weekly = screen.getByRole('button', { name: 'Weekly' });
  weekly.focus();
  const week = json(reportOf());
  answer(week);
  await answered(week);
  expect(screen.getByText('Nov 2 – Nov 8')).toBeInTheDocument();
  expect(weekly).toHaveFocus();
});

test('the first and last periods of the range do not move past it (#130)', async () => {
  const at = (from: string, to: string) => ({ ...reportOf().current, from, to });
  const fetchMock = serve((url) => {
    const month = url.includes('period=month');
    const date = new URL(url, 'http://test').searchParams.get('date')!;
    if (date.startsWith('2099')) {
      return json(
        reportOf({
          period: month ? 'month' : 'week',
          current: month ? at('2099-12-01', '2099-12-31') : at('2099-12-28', '2100-01-03'),
        }),
      );
    }
    return json(
      reportOf({
        period: month ? 'month' : 'week',
        current: month ? at('2000-01-01', '2000-01-31') : at('1999-12-27', '2000-01-02'),
      }),
    );
  });
  window.history.replaceState(null, '', '/dashboard?period=week&date=2000-01-01');
  renderApp();
  await screen.findByText('Dec 27, 1999 – Jan 2, 2000');
  const previous = screen.getByRole('button', { name: 'Previous week' });
  expect(previous).toHaveAttribute('aria-disabled', 'true');
  expect(previous).toHaveAccessibleDescription('Records can be kept from 2000-01-01 to 2099-12-31');
  expect(screen.getByRole('button', { name: 'Next week' })).not.toHaveAttribute('aria-disabled');
  const before = reportCalls(fetchMock).length;
  fireEvent.click(previous);
  expect(window.location.search).toBe('?period=week&date=2000-01-01');
  expect(reportCalls(fetchMock)).toHaveLength(before);

  fireEvent.click(screen.getByRole('button', { name: 'Monthly' }));
  await screen.findByText('Jan 1 – Jan 31, 2000');
  expect(screen.getByRole('button', { name: 'Previous month' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );

  window.history.pushState({}, '', '/dashboard?period=week&date=2099-12-31');
  fireEvent(window, new PopStateEvent('popstate'));
  await screen.findByText('Dec 28, 2099 – Jan 3, 2100');
  expect(screen.getByRole('button', { name: 'Next week' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  expect(screen.getByRole('button', { name: 'Previous week' })).not.toHaveAttribute(
    'aria-disabled',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Monthly' }));
  await screen.findByText('Dec 1 – Dec 31, 2099');
  expect(screen.getByRole('button', { name: 'Next month' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
});

test('the week before the second week of 2000 is asked for by a day in range (#130 review)', async () => {
  const at = (from: string, to: string) => ({ ...reportOf().current, from, to });
  const fetchMock = serve((url) =>
    json(
      reportOf({
        current: url.endsWith('date=2000-01-05')
          ? at('2000-01-03', '2000-01-09')
          : at('1999-12-27', '2000-01-02'),
      }),
    ),
  );
  window.history.replaceState(null, '', '/dashboard?period=week&date=2000-01-05');
  renderApp();
  await screen.findByText('Jan 3 – Jan 9, 2000');
  fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
  expect(await screen.findByText('Dec 27, 1999 – Jan 2, 2000')).toBeInTheDocument();
  expect(reportCalls(fetchMock).at(-1)).toBe('/api/report?period=week&date=2000-01-01');
  expect(screen.queryByText(/Records can be kept from/)).not.toBeInTheDocument();
});

test('a report still on its way does not land next to the word about a date out of range (#130 review)', async () => {
  let answer: (response: Response) => void = () => {};
  const fetchMock = serve(
    () =>
      new Promise<Response>((resolve) => {
        answer = resolve;
      }),
  );
  renderApp();
  // The week's report is on its way before the address moves out of range.
  await waitFor(() => expect(reportCalls(fetchMock)).toHaveLength(1));
  window.history.pushState(null, '', '/dashboard?period=week&date=1999-06-01');
  fireEvent(window, new PopStateEvent('popstate'));
  await screen.findByText('Records can be kept from 2000-01-01 to 2099-12-31: 1999-06-01');
  const late = json(reportOf());
  answer(late);
  await answered(late);
  expect(screen.queryByText('Nov 2 – Nov 8')).not.toBeInTheDocument();
});

test('a date in the address outside the range is said, not shown as an empty report (#130)', async () => {
  const fetchMock = serve(() => json(reportOf()));
  window.history.replaceState(null, '', '/dashboard?period=week&date=1999-06-01');
  renderApp();
  expect(
    await screen.findByText('Records can be kept from 2000-01-01 to 2099-12-31: 1999-06-01'),
  ).toBeInTheDocument();
  expect(reportCalls(fetchMock)).toEqual([]);
  const move = await screen.findByRole('button', { name: 'Go to this week' });
  move.focus();
  fireEvent.click(move);
  const span = await screen.findByText('Nov 2 – Nov 8');
  // The button goes with the word; focus moves to the period shown, not to the page.
  await waitFor(() => expect(span).toHaveFocus());
  expect(reportCalls(fetchMock)).toEqual([`/api/report?period=week&date=${today}`]);
});

test('drinking compares the share of recorded days, since the periods may hold different numbers', async () => {
  serve(() =>
    json(
      reportOf({
        current: { ...reportOf().current, drinking: { days: 2, drinkingDays: 2 } },
        previous: { ...reportOf().previous, drinking: { days: 7, drinkingDays: 2 } },
      }),
    ),
  );
  renderApp();
  await screen.findByText('Nov 2 – Nov 8');
  // Two of two against two of seven: the same count, but not the same share.
  expect(stat('Days with drinking')).toHaveTextContent('2 days (100%)');
  expect(stat('Days with drinking')).toHaveTextContent('+71%p vs last week (7 days)');
});

test('an answer for a period already left does not replace the one on screen', async () => {
  let finishWeek = (_response: Response) => {};
  let first = true;
  serve((url) => {
    if (url.includes('period=week') && first) {
      first = false;
      return new Promise((resolve) => (finishWeek = resolve));
    }
    return json(
      url.includes('period=month')
        ? reportOf({
            period: 'month',
            current: { ...reportOf().current, from: '2026-11-01', to: '2026-11-30' },
          })
        : reportOf(),
    );
  });
  renderApp();
  // The week's report is on its way before the month is asked for.
  await waitFor(() => expect(first).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: 'Monthly' }));
  expect(await screen.findByText('Nov 1 – Nov 30')).toBeInTheDocument();
  const late = json(
    reportOf({
      current: { ...reportOf().current, calories: { days: 1, incompleteDays: 0, average: 600 } },
    }),
  );
  finishWeek(late);
  await answered(late);
  expect(screen.getByText('Nov 1 – Nov 30')).toBeInTheDocument();
  expect(stat('Average daily calories')).toHaveTextContent('1,850kcal');
});

test('a date in the address that does not exist falls back to the server date', async () => {
  const fetchMock = serve(() => json(reportOf()));
  window.history.replaceState(null, '', '/dashboard?period=week&date=2026-02-30');
  renderApp();
  await screen.findByText('Nov 2 – Nov 8');
  expect(reportCalls(fetchMock)).toEqual([`/api/report?period=week&date=${today}`]);
});

test('without the server date the page says why, instead of loading forever', async () => {
  const fetchMock = vi.fn((_url: string) =>
    Promise.resolve(
      new Response(JSON.stringify({ error: 'Cannot connect to the database' }), { status: 503 }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  renderApp();
  expect(await screen.findByText(/today date is unknown/)).toBeInTheDocument();
  expect(screen.queryByRole('status', { name: 'Loading report' })).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith('/api/report'))).toBe(false);
});

test('one failed check of the server keeps the report already on screen', async () => {
  let healthy = true;
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(
      url.startsWith('/api/report')
        ? json(reportOf())
        : url === '/api/reminders'
          ? json(noReminders)
          : healthy
            ? json({ today })
            : json({ error: 'Cannot reach the server' }, 503),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  renderApp();
  await screen.findByText('Nov 2 – Nov 8');
  healthy = false;
  // Returning to the tab checks the server again.
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  expect(await findLive('alert')).toHaveTextContent('Cannot reach the server');
  expect(screen.getByText('Nov 2 – Nov 8')).toBeInTheDocument();
  expect(stat('Average daily calories')).toHaveTextContent('1,850kcal');
  expect(screen.queryByText(/today date is unknown/)).not.toBeInTheDocument();
});

test('going back to a period just shown brings it back at once, without asking again (#282)', async () => {
  const month = reportOf({
    period: 'month',
    current: { ...reportOf().current, from: '2026-11-01', to: '2026-11-30' },
  });
  const fetchMock = serve((url) => json(url.includes('period=month') ? month : reportOf()));
  renderApp();
  await screen.findByText('Nov 2 – Nov 8');
  fireEvent.click(screen.getByRole('button', { name: 'Monthly' }));
  await screen.findByText('Nov 1 – Nov 30');
  fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));
  // Already there in the same render: the week is still fresh in the cache.
  expect(screen.getByText('Nov 2 – Nov 8')).toBeInTheDocument();
  expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  expect(reportCalls(fetchMock)).toHaveLength(2);
});

test('a period cached a while ago is shown dimmed while it is read again (#282 review)', async () => {
  const month = reportOf({
    period: 'month',
    current: { ...reportOf().current, from: '2026-11-01', to: '2026-11-30' },
  });
  let finishWeek: () => void = () => {};
  let weeks = 0;
  serve((url) =>
    url.includes('period=month')
      ? json(month)
      : ++weeks === 1
        ? json(reportOf())
        : new Promise<Response>((resolve) => (finishWeek = () => resolve(json(reportOf())))),
  );
  renderApp();
  await screen.findByText('Nov 2 – Nov 8');
  fireEvent.click(screen.getByRole('button', { name: 'Monthly' }));
  await screen.findByText('Nov 1 – Nov 30');
  // Half a minute later the week in the cache is no longer fresh.
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now + 31_000);
  fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));
  await waitFor(() => expect(weeks).toBe(2));
  expect(screen.getByText('Nov 2 – Nov 8')).toBeInTheDocument();
  expect(stat('Average daily calories').closest('[aria-busy="true"]')).not.toBeNull();
  finishWeek();
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
});

test('the next-day condition is compared per input, and a side with too few days says so', async () => {
  serve(() => json(reportOf()));
  renderApp();
  await screen.findByRole('heading', { name: 'Condition the next day' });
  const sleep = screen.getByRole('region', { name: 'Short sleep' });
  const rows = within(sleep).getAllByRole('row');
  // Header, then the two groups with their day counts and the three averages.
  expect(within(at(rows, 1)).getByText('Slept little')).toBeInTheDocument();
  expect(within(at(rows, 1)).getByText('(4 days)')).toBeInTheDocument();
  expect(
    within(at(rows, 1))
      .getAllByRole('cell')
      .map((cell) => cell.textContent),
  ).toEqual(['2.5', '3.0', '4.5']);
  expect(within(screen.getByRole('region', { name: 'Drinking' })).getByRole('table')).toBeTruthy();
  // A lot of sugar has no days on one side, under the minimum of 3, so a message replaces the table.
  const junk = screen.getByRole('region', { name: 'Sugar' });
  expect(within(junk).queryByRole('table')).not.toBeInTheDocument();
  expect(within(junk).getByText(/Too few days to compare/)).toHaveTextContent('0 and 5 so far');
});

test('opening the dashboard right after a save reads the report again (#541)', async () => {
  const reportReads = vi.fn();
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.startsWith('/api/report')) reportReads();
      const body = url.startsWith('/api/report')
        ? reportOf()
        : url.startsWith('/api/symptoms')
          ? { date: today, notes: [] }
          : noReminders;
      return Promise.resolve(new Response(JSON.stringify(body)));
    }),
  );
  const openDashboard = () =>
    renderWithQuery(
      <MemoryRouter>
        <ReportPage health={{ state: 'ok', today }} />
      </MemoryRouter>,
    );
  const first = openDashboard();
  await waitFor(() => expect(reportReads).toHaveBeenCalledTimes(1));
  await screen.findAllByText(/1,850kcal/);
  first.unmount();
  // With nothing saved in between, the report it has is still fresh.
  const again = openDashboard();
  await screen.findAllByText(/1,850kcal/);
  again.unmount();
  expect(reportReads).toHaveBeenCalledTimes(1);

  const card = renderWithQuery(<SymptomsCard date={today} />);
  fireEvent.change(await screen.findByLabelText('Add a pain or symptom'), {
    target: { value: 'made-up ache' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(screen.getByLabelText('Add a pain or symptom')).toHaveValue(''));
  card.unmount();
  openDashboard();
  await waitFor(() => expect(reportReads).toHaveBeenCalledTimes(2));
});
