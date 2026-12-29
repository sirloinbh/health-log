import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { App } from './app';
import { answered } from './test/answered';
import { at } from './test/at';
import { findLive, getLive } from './test/live';
import { mainMenu } from './test/main-menu';

const noMeals = () =>
  new Response(
    JSON.stringify({
      entries: [],
      totals: Object.fromEntries(
        ['calories', 'carbs', 'protein', 'fat', 'sugars', 'sodium'].map((key) => [
          key,
          { value: null, missing: 0 },
        ]),
      ),
      junk: Object.fromEntries(
        ['week', 'month'].map((key) => [
          key,
          {
            from: '2026-03-01',
            to: '2026-03-31',
            times: 0,
            days: 0,
            calories: { value: null, missing: 0 },
          },
        ]),
      ),
    }),
  );

const noIntake = (url: string) =>
  new Response(
    JSON.stringify({
      date: url.slice(-10),
      kinds: Object.fromEntries(
        ['coffee', 'tea', 'energy', 'other_caffeine'].map((kind) => [
          kind,
          { count: 0, amount: 0 },
        ]),
      ),
      caffeineMg: 0,
    }),
  );
const noRate = { days: 0, yes: 0 };
const noSleepRate = { days: 0, yes: 0, normal: 0, short: 0 };
const noChecks = () =>
  new Response(
    JSON.stringify({
      record: null,
      week: {
        from: '2026-03-09',
        to: '2026-03-15',
        diet: noRate,
        water: noRate,
        smoked: noRate,
        drank: noRate,
        sugar: noRate,
        sleep: noSleepRate,
      },
      month: {
        from: '2026-03-01',
        to: '2026-03-31',
        diet: noRate,
        water: noRate,
        smoked: noRate,
        drank: noRate,
        sugar: noRate,
        sleep: noSleepRate,
      },
    }),
  );

const noGoals = (url: string) =>
  new Response(
    JSON.stringify({
      date: url.slice(-10),
      items: ['calories', 'protein', 'sober_days'].map((item) => ({
        item,
        goal: null,
        status: null,
        actual:
          item === 'sober_days'
            ? { from: '2026-03-09', to: '2026-03-15', recordedDays: 0, soberDays: 0 }
            : { entries: 0, total: null, missing: 0 },
      })),
      checks: null,
    }),
  );

const noSummary = (url: string) =>
  new Response(
    JSON.stringify({
      date: url.slice(-10),
      records: { meals: false, body: false, check: false, sleep: false },
      done: 0,
      total: 4,
      streak: 0,
    }),
  );

// Today's page shows what is coming up (#48).
const noReminders = { today: '2026-03-15', until: '2026-03-22', leadDays: 7, reminders: [] };

// The day's cards load along with the page.
const dayCard = (url: string) =>
  url === '/api/meals/recent'
    ? new Response(JSON.stringify({ items: [] }))
    : url.startsWith('/api/meals')
      ? noMeals()
      : url.startsWith('/api/day-summary/')
        ? noSummary(url)
        : url.startsWith('/api/workout-memo')
          ? new Response(JSON.stringify({ state: 'ok', workouts: [] }))
          : url.startsWith('/api/symptoms/')
            ? new Response(JSON.stringify({ date: url.slice(-10), notes: [] }))
            : url.startsWith('/api/intake')
              ? noIntake(url)
              : url.startsWith('/api/checks')
                ? noChecks()
                : url.startsWith('/api/goals/days/')
                  ? noGoals(url)
                  : url === '/api/foods/recent'
                    ? new Response(JSON.stringify({ foods: [] }))
                    : url === '/api/reminders'
                      ? new Response(JSON.stringify(noReminders))
                      : null;

const health = (body: object, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(dayCard(url) ?? new Response(JSON.stringify(body), { status })),
    ),
  );

const open = (path: string) => {
  window.history.replaceState(null, '', path);
  render(<App />);
};

test('the main menu opens the day the server counts as today', async () => {
  // Far from any real clock, so a browser-computed "today" would fail this.
  health({ today: '2026-03-15' });
  render(<App />);
  const menu = mainMenu();
  fireEvent.click(within(menu).getByRole('link', { name: 'Daily record' }));
  expect(await screen.findByText('Sunday, March 15, 2026')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/daily/2026-03-15');
  expect(within(menu).getByRole('link', { name: 'Daily record' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('the previous and next day links move across a month boundary', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-02-28');
  fireEvent.click(screen.getByRole('link', { name: 'Next day' }));
  expect(await screen.findByText('Sunday, March 1, 2026')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Previous day' }));
  expect(await screen.findByText('Saturday, February 28, 2026')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/daily/2026-02-28');
});

const chip = (name: string) =>
  within(screen.getByRole('group', { name: 'Quick dates' })).getByRole('button', { name });

test('the Today chip returns to the server date and is marked once there', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-01-01');
  await screen.findByText('Thursday, January 1, 2026');
  // The chips wait for the server's today.
  fireEvent.click(await screen.findByRole('button', { name: 'Today' }));
  expect(await screen.findByText('Sunday, March 15, 2026')).toBeInTheDocument();
  expect(chip('Today')).toHaveAttribute('aria-pressed', 'true');
});

test('the Yesterday chip opens the day before the server date', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  fireEvent.click(await screen.findByRole('button', { name: 'Yesterday' }));
  expect(await screen.findByText('Saturday, March 14, 2026')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/daily/2026-03-14');
  // The day shown is not the older today, so the chip leads back to it.
  fireEvent.click(chip('Today'));
  expect(await screen.findByText('Sunday, March 15, 2026')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Next day' }));
  await screen.findByText('Monday, March 16, 2026');
});

test('the week strip opens a day of the week in one tap', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  const strip = screen.getByRole('navigation', { name: 'Days of this week' });
  // 2026-03-15 is a Sunday, so its week runs from the 15th to the 21st.
  expect(within(strip).getByRole('link', { current: 'date' })).toHaveTextContent('Sun15');
  fireEvent.click(within(strip).getByRole('link', { name: /Wed18/ }));
  expect(await screen.findByText('Wednesday, March 18, 2026')).toBeInTheDocument();
});

test('picking a date opens that day', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  fireEvent.change(screen.getByLabelText('Choose date'), { target: { value: '2026-03-02' } });
  expect(await screen.findByText('Monday, March 2, 2026')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/daily/2026-03-02');
});

test('a year still being typed does not change the page', () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  const input = screen.getByLabelText('Choose date');
  fireEvent.change(input, { target: { value: '0002-03-15' } });
  expect(window.location.pathname).toBe('/daily/2026-03-15');
  expect(input).toHaveValue('0002-03-15');
  fireEvent.blur(input);
  expect(input).toHaveValue('2026-03-15');
});

test('a date that does not exist shows an error with a way back', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-02-30');
  expect(getLive('alert')).toHaveTextContent('Not a real date: 2026-02-30');
  expect(screen.queryByRole('heading', { level: 2, name: 'Daily check' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: "Go to today's record" }));
  expect(await screen.findByText('Sunday, March 15, 2026')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/daily/2026-03-15');
});

test('a server error is reported instead of guessing today', async () => {
  health({ error: 'Server error occurred' }, 500);
  open('/daily');
  expect(await findLive('alert')).toHaveTextContent('Server error occurred');
  expect(window.location.pathname).toBe('/daily');
});

test('an unreachable server is reported instead of guessing today', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
  );
  open('/daily');
  expect(await findLive('alert')).toHaveTextContent('Cannot reach the server');
  expect(window.location.pathname).toBe('/daily');
});

test('an app left open past midnight picks up the new today', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  // Upcoming shows only on the server's today, so the page has today by now.
  await screen.findByRole('heading', { level: 2, name: 'Upcoming' });
  expect(chip('Today')).toHaveAttribute('aria-pressed', 'true');

  health({ today: '2026-03-16' });
  await act(async () => {
    vi.advanceTimersByTime(60_000);
    await Promise.resolve();
  });
  await waitFor(() => expect(chip('Today')).toHaveAttribute('aria-pressed', 'false'));
  fireEvent.click(chip('Today'));
  expect(await screen.findByText('Monday, March 16, 2026')).toBeInTheDocument();
});

test('returning to the tab checks today again', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  await screen.findByRole('heading', { level: 2, name: 'Upcoming' });

  health({ today: '2026-03-16' });
  fireEvent(document, new Event('visibilitychange', { bubbles: true }));
  await waitFor(() => expect(chip('Today')).toHaveAttribute('aria-pressed', 'false'));
  fireEvent.click(chip('Today'));
  expect(await screen.findByText('Monday, March 16, 2026')).toBeInTheDocument();
});

test('a slow older response does not overwrite a newer today', async () => {
  const respond = (today: string) => new Response(JSON.stringify({ today }));
  const checks: ((response: Response) => void)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url === '/api/health'
        ? new Promise<Response>((resolve) => checks.push(resolve))
        : Promise.resolve(dayCard(url) ?? respond('2026-03-16')),
    ),
  );
  open('/daily/2026-03-16');
  await waitFor(() => expect(checks).toHaveLength(1));
  // Returning to the tab while a check is out starts none beside it: one check at a time (#220),
  // so an older answer cannot land after a newer one.
  fireEvent(document, new Event('visibilitychange', { bubbles: true }));
  const older = respond('2026-03-15');
  at(checks, 0)(older);
  await answered(older);
  expect(checks).toHaveLength(1);
  await waitFor(() => expect(chip('Today')).toHaveAttribute('aria-pressed', 'false'));
  // The day shown is not the older today, so the chip leads back to it.
  fireEvent.click(chip('Today'));
  expect(await screen.findByText('Sunday, March 15, 2026')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Next day' }));
  await screen.findByText('Monday, March 16, 2026');

  // The next check brings the newer today, and it is shown: Upcoming shows only on today.
  fireEvent(document, new Event('visibilitychange', { bubbles: true }));
  await waitFor(() => expect(checks).toHaveLength(2));
  at(checks, 1)(respond('2026-03-16'));
  expect(await screen.findByRole('heading', { level: 2, name: 'Upcoming' })).toBeInTheDocument();
  await waitFor(() => expect(chip('Today')).toHaveAttribute('aria-pressed', 'true'));
});

test('moving to another day is announced to screen readers', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  // A live region announces changes only if the same element stays and its text changes.
  const region = screen.getByText('Sunday, March 15, 2026');
  expect(region).toHaveAttribute('aria-live', 'polite');
  fireEvent.click(screen.getByRole('link', { name: 'Next day' }));
  await screen.findByText('Monday, March 16, 2026');
  expect(region).toBeInTheDocument();
  expect(region).toHaveTextContent('Monday, March 16, 2026');
});

test('going back ends a typed edit, so the field matches the page and history stays intact', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  const input = screen.getByLabelText('Choose date');
  fireEvent.change(input, { target: { value: '2026-12-25' } });
  await screen.findByText('Friday, December 25, 2026');

  window.history.back();
  await screen.findByText('Sunday, March 15, 2026');
  expect(input).toHaveValue('2026-03-15');

  // A new edit must add an entry, not replace the day we came back to.
  fireEvent.change(input, { target: { value: '2026-03-20' } });
  await screen.findByText('Friday, March 20, 2026');
  window.history.back();
  await screen.findByText('Sunday, March 15, 2026');
  window.history.forward();
  await screen.findByText('Friday, March 20, 2026');
});

test('the calendar offers only the range the page opens', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2000-01-15');
  fireEvent.click(screen.getByRole('button', { name: 'Pick choose date from a calendar' }));
  const calendar = await screen.findByRole('dialog', { name: 'Calendar' });
  expect(within(calendar).getByRole('button', { name: /January 1, 2000/ })).toBeEnabled();
  fireEvent.click(within(calendar).getByRole('button', { name: /Previous month/ }));
  expect(within(calendar).queryByRole('button', { name: /December 31, 1999/ })).not.toBeEnabled();
});

test('picking a day in the calendar opens it', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  fireEvent.click(screen.getByRole('button', { name: 'Pick choose date from a calendar' }));
  const calendar = await screen.findByRole('dialog', { name: 'Calendar' });
  fireEvent.click(within(calendar).getByRole('button', { name: /March 3, 2026/ }));
  expect(await screen.findByText('Tuesday, March 3, 2026')).toBeInTheDocument();
});

test('typing the date already shown leaves no history entry', () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  const input = screen.getByLabelText('Choose date');
  const before = window.history.length;
  fireEvent.change(input, { target: { value: '0202-03-15' } });
  fireEvent.change(input, { target: { value: '2026-03-15' } });
  expect(window.history.length).toBe(before);
  expect(input).toHaveValue('2026-03-15');
});

test('typing a date leaves one history entry and blur starts a new one', () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  const input = screen.getByLabelText('Choose date');
  const before = window.history.length;
  fireEvent.change(input, { target: { value: '2026-01-15' } });
  fireEvent.change(input, { target: { value: '2026-12-15' } });
  fireEvent.change(input, { target: { value: '2026-12-25' } });
  expect(window.location.pathname).toBe('/daily/2026-12-25');
  expect(window.history.length).toBe(before + 1);

  fireEvent.blur(input);
  fireEvent.change(input, { target: { value: '2026-12-26' } });
  expect(window.history.length).toBe(before + 2);
});

test('each day loads its own daily check', async () => {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(dayCard(url) ?? new Response(JSON.stringify({ today: '2026-03-15' }))),
  );
  vi.stubGlobal('fetch', fetchMock);
  open('/daily/2026-03-15');
  await screen.findByLabelText('Note');
  fireEvent.click(screen.getByRole('link', { name: 'Next day' }));
  await screen.findByText('Monday, March 16, 2026');
  await screen.findByLabelText('Note');
  const checkCalls = fetchMock.mock.calls
    .map(([url]) => url)
    .filter((url) => url.startsWith('/api/checks'));
  expect(checkCalls).toEqual(['/api/checks/2026-03-15', '/api/checks/2026-03-16']);
});

test('a slow reply for the day just left does not fill in the new day', async () => {
  const replies = new Map<string, (response: Response) => void>();
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url.startsWith('/api/checks')
        ? new Promise((resolve) => replies.set(url, resolve))
        : Promise.resolve(dayCard(url) ?? new Response(JSON.stringify({ today: '2026-03-15' }))),
    ),
  );
  open('/daily/2026-03-15');
  await waitFor(() => expect(replies.has('/api/checks/2026-03-15')).toBe(true));
  fireEvent.click(screen.getByRole('link', { name: 'Next day' }));
  await screen.findByText('Monday, March 16, 2026');
  await waitFor(() => expect(replies.has('/api/checks/2026-03-16')).toBe(true));

  replies.get('/api/checks/2026-03-16')?.(noChecks());
  await screen.findByLabelText('Note');
  const empty = await noChecks().json();
  const late = new Response(
    JSON.stringify({
      ...empty,
      record: {
        date: '2026-03-15',
        dietLevel: null,
        waterLevel: null,
        smoked: null,
        drank: null,
        muchSugar: null,
        sleepLevel: 'good',
        mood: null,
        energy: null,
        stress: null,
        memo: '어제의 메모',
      },
    }),
  );
  replies.get('/api/checks/2026-03-15')?.(late);
  await answered(late);
  expect(screen.queryByText('어제의 메모')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Note')).toHaveValue('');
});

test('a slow meal reply for the day just left does not fill in the new day', async () => {
  const replies = new Map<string, (response: Response) => void>();
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url.startsWith('/api/meals') && url !== '/api/meals/recent'
        ? new Promise((resolve) => replies.set(url, resolve))
        : Promise.resolve(dayCard(url) ?? new Response(JSON.stringify({ today: '2026-03-15' }))),
    ),
  );
  open('/daily/2026-03-15');
  await waitFor(() => expect(replies.has('/api/meals/2026-03-15')).toBe(true));
  fireEvent.click(screen.getByRole('link', { name: 'Next day' }));
  await screen.findByText('Monday, March 16, 2026');
  await waitFor(() => expect(replies.has('/api/meals/2026-03-16')).toBe(true));

  replies.get('/api/meals/2026-03-16')?.(noMeals());
  await screen.findByText('Nothing recorded yet.');
  const eaten = {
    id: 1,
    name: '어제의 김밥',
    brand: null,
    servings: 1,
    servingSize: null,
    servingUnit: null,
    calories: 300,
  };
  const body = (await noMeals().json()) as { totals: object; junk: object };
  const late = new Response(
    JSON.stringify({ entries: [eaten], totals: body.totals, junk: body.junk }),
  );
  replies.get('/api/meals/2026-03-15')?.(late);
  await answered(late);
  expect(screen.queryByText('어제의 김밥')).not.toBeInTheDocument();
});

test('a day shows a place for each record kind', () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  for (const name of ['What I ate', 'Body', 'Caffeine', 'Daily check', 'Clinic and medication']) {
    expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
  }
});

test('an address outside the range says which days can be recorded, with a way back', () => {
  health({ today: '2026-03-15' });
  for (const date of ['1999-12-31', '2100-01-01', '0002-03-15', '9999-12-31']) {
    open(`/daily/${date}`);
    expect(getLive('alert')).toHaveTextContent(
      `Records can be kept from 2000-01-01 to 2099-12-31: ${date}`,
    );
    expect(screen.getByRole('link', { name: "Go to today's record" })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Daily check' })).not.toBeInTheDocument();
    cleanup();
  }
});

test('at either end of the range the previous or next day stays in place but goes nowhere', () => {
  health({ today: '2026-03-15' });
  open('/daily/2000-01-01');
  const previous = screen.getByRole('link', { name: 'Previous day' });
  expect(previous).toHaveAttribute('aria-disabled', 'true');
  expect(previous).toHaveAccessibleDescription('Records can be kept from 2000-01-01 to 2099-12-31');
  fireEvent.click(previous);
  expect(window.location.pathname).toBe('/daily/2000-01-01');
  expect(screen.getByRole('link', { name: 'Next day' })).toHaveAttribute(
    'href',
    '/daily/2000-01-02',
  );
  expect(screen.getByRole('link', { name: 'Next day' })).not.toHaveAttribute('aria-disabled');
  cleanup();

  open('/daily/2099-12-31');
  expect(screen.getByRole('link', { name: 'Next day' })).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getByRole('link', { name: 'Previous day' })).toHaveAttribute(
    'href',
    '/daily/2099-12-30',
  );
});

test('stepping onto the first day keeps keyboard focus on the previous day link', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2000-01-02');
  const previous = screen.getByRole('link', { name: 'Previous day' });
  previous.focus();
  fireEvent.click(previous);
  expect(await screen.findByText('Saturday, January 1, 2000')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Previous day' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  expect(screen.getByRole('link', { name: 'Previous day' })).toHaveFocus();
});

test('leaving the field on a date out of range says why, even for a year cut short', () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  const input = screen.getByLabelText('Choose date');
  const message = () => screen.queryByText('Records can be kept from 2000-01-01 to 2099-12-31');
  // Chrome stops the year at the field's max, so typing 2100 can leave 0210.
  fireEvent.change(input, { target: { value: '0210-01-01' } });
  expect(message()).not.toBeInTheDocument();
  fireEvent.blur(input);
  expect(message()).toBeInTheDocument();
  expect(input).toHaveValue('2026-03-15');

  fireEvent.change(input, { target: { value: '2026-03' } });
  expect(message()).not.toBeInTheDocument();
});

test('a typed date outside the range is explained and does not change the page', () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  const input = screen.getByLabelText('Choose date');
  const message = () => screen.queryByText('Records can be kept from 2000-01-01 to 2099-12-31');

  // A year still being typed is not worth a word yet.
  fireEvent.change(input, { target: { value: '0199-12-31' } });
  expect(message()).not.toBeInTheDocument();

  fireEvent.change(input, { target: { value: '1999-12-31' } });
  expect(message()).toBeInTheDocument();
  expect(window.location.pathname).toBe('/daily/2026-03-15');
  fireEvent.change(input, { target: { value: '2100-01-01' } });
  expect(message()).toBeInTheDocument();

  fireEvent.change(input, { target: { value: '2026-03-02' } });
  expect(message()).not.toBeInTheDocument();
  expect(window.location.pathname).toBe('/daily/2026-03-02');
});

test('a word about the range left on one day does not come back after going there and back', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  const input = screen.getByLabelText('Choose date');
  const message = () => screen.queryByText('Records can be kept from 2000-01-01 to 2099-12-31');
  fireEvent.change(input, { target: { value: '0210-01-01' } });
  fireEvent.blur(input);
  expect(message()).toBeInTheDocument();

  fireEvent.click(screen.getByRole('link', { name: 'Next day' }));
  expect(await screen.findByText('Monday, March 16, 2026')).toBeInTheDocument();
  expect(message()).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Previous day' }));
  expect(await screen.findByText('Sunday, March 15, 2026')).toBeInTheDocument();
  expect(message()).not.toBeInTheDocument();
});

test("today's page shows what is coming up, and another day does not ask for it (#48)", async () => {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(dayCard(url) ?? new Response(JSON.stringify({ today: '2026-03-15' }))),
  );
  vi.stubGlobal('fetch', fetchMock);
  open('/daily/2026-03-15');
  expect(
    await screen.findByText('No clinic appointments or medication end dates in the next 7 days.'),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Previous day' }));
  await screen.findByText('Saturday, March 14, 2026');
  await screen.findByLabelText('Note');
  expect(screen.queryByRole('heading', { name: 'Upcoming' })).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.filter(([url]) => url === '/api/reminders')).toHaveLength(1);
});

test("one failed check of the server keeps today's coming-up card (#48)", async () => {
  let healthy = true;
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(
      dayCard(url) ??
        (healthy
          ? new Response(JSON.stringify({ today: '2026-03-15' }))
          : new Response(JSON.stringify({ error: 'Cannot reach the server' }), { status: 503 })),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  open('/daily/2026-03-15');
  await screen.findByText('No clinic appointments or medication end dates in the next 7 days.');
  healthy = false;
  fireEvent(document, new Event('visibilitychange', { bubbles: true }));
  expect(await screen.findByText('Cannot reach the server')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Upcoming' })).toBeInTheDocument();
  // Coming back reads the list again in place; it stays on screen meanwhile.
  expect(
    screen.getByText('No clinic appointments or medication end dates in the next 7 days.'),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText('Loading upcoming items')).not.toBeInTheDocument();
});

test('swiping sideways on the cards moves to the day before or after', async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  await screen.findByRole('heading', { level: 2, name: 'Upcoming' });
  // The cards enter again on each day, so the element is looked up for each swipe.
  const swipe = (from: number, to: number) => {
    const cards = document.querySelector('[data-slot="reveal"]')!;
    fireEvent.touchStart(cards, { touches: [{ clientX: from, clientY: 100 }] });
    fireEvent.touchEnd(cards, { changedTouches: [{ clientX: to, clientY: 104 }] });
  };
  swipe(300, 100);
  expect(await screen.findByText('Monday, March 16, 2026')).toBeInTheDocument();
  swipe(100, 300);
  expect(await screen.findByText('Sunday, March 15, 2026')).toBeInTheDocument();
});

/** Opens the day and answers one question of its daily check, without saving. */
const answerOneCheck = async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-15');
  const water = await screen.findByRole('group', { name: 'How was your water?' });
  fireEvent.click(within(water).getByRole('button', { name: 'Enough' }));
  return within(water).getByRole('button', { name: 'Enough' });
};
const dayShown = () => window.location.pathname;
const question = { name: 'Discard unsaved changes?' };

test('a swipe over a half-filled daily check keeps the day and the answers (#534)', async () => {
  const answer = await answerOneCheck();
  expect(answer).toHaveAttribute('aria-pressed', 'true');
  const swipe = () => {
    fireEvent.touchStart(answer, { touches: [{ clientX: 300, clientY: 100 }] });
    fireEvent.touchEnd(answer, { changedTouches: [{ clientX: 100, clientY: 104 }] });
  };
  swipe();
  expect(dayShown()).toBe('/daily/2026-03-15');
  expect(answer).toBeInTheDocument();
  expect(answer).toHaveAttribute('aria-pressed', 'true');

  // Back to the answers it started with, there is nothing to lose and the same swipe moves again.
  const water = screen.getByRole('group', { name: 'How was your water?' });
  fireEvent.click(at(within(water).getAllByRole('button'), 0));
  swipe();
  expect(await screen.findByText('Monday, March 16, 2026')).toBeInTheDocument();
});

test.each([
  ['the next day link', () => screen.getByRole('link', { name: 'Next day' }), '2026-03-16'],
  ['the week strip', () => screen.getByRole('link', { name: /Wed18/ }), '2026-03-18'],
  ['a chip', () => chip('Yesterday'), '2026-03-14'],
])('%s asks before unsaved input is dropped (#534)', async (_, control, day) => {
  const answer = await answerOneCheck();
  await screen.findByRole('button', { name: 'Yesterday' });
  fireEvent.click(control());
  await screen.findByRole('dialog', question);
  expect(dayShown()).toBe('/daily/2026-03-15');

  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(dayShown()).toBe('/daily/2026-03-15');
  expect(answer).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(control());
  fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
  await waitFor(() => expect(dayShown()).toBe(`/daily/${day}`));
  // The new day starts with nothing unsaved, so the next move does not ask.
  fireEvent.click(screen.getByRole('link', { name: 'Next day' }));
  await waitFor(() => expect(dayShown()).not.toBe(`/daily/${day}`));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

/** Comes from the day before inside the app, so Back has an entry of the app to go to. */
const answerAfterDayBefore = async () => {
  health({ today: '2026-03-15' });
  open('/daily/2026-03-14');
  fireEvent.click(await screen.findByRole('link', { name: 'Next day' }));
  await waitFor(() => expect(dayShown()).toBe('/daily/2026-03-15'));
  const water = await screen.findByRole('group', { name: 'How was your water?' });
  fireEvent.click(within(water).getByRole('button', { name: 'Enough' }));
  return within(water).getByRole('button', { name: 'Enough' });
};
const menuLink = (name: string) => within(mainMenu()).getByRole('link', { name });

test.each([
  ['the main menu', () => fireEvent.click(menuLink('Clinic')), '/visits'],
  // The menu item of the page itself opens today's day again, with every card new.
  ['its own menu item', () => fireEvent.click(menuLink('Daily record')), '/daily/2026-03-15'],
  ['the Back button', () => window.history.back(), '/daily/2026-03-14'],
])('%s asks before unsaved input is dropped (#563)', async (_, leave, target) => {
  const answer = await answerAfterDayBefore();
  leave();
  await screen.findByRole('dialog', question);
  await waitFor(() => expect(dayShown()).toBe('/daily/2026-03-15'));
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(dayShown()).toBe('/daily/2026-03-15');
  expect(answer).toBeInTheDocument();
  expect(answer).toHaveAttribute('aria-pressed', 'true');

  leave();
  fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
  await waitFor(() => expect(answer).not.toBeInTheDocument());
  await waitFor(() => expect(dayShown()).toBe(target));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('a page picked in the search asks as well (#563)', async () => {
  const answer = await answerOneCheck();
  fireEvent.click(screen.getByRole('button', { name: 'Search this app' }));
  fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'Lab results' } });
  fireEvent.click(await screen.findByRole('option', { name: /Lab results/ }));
  await screen.findByRole('dialog', question);
  expect(dayShown()).toBe('/daily/2026-03-15');
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(answer).toHaveAttribute('aria-pressed', 'true');
});

test('Back leaves in one step and without a question once nothing is unsaved (#563)', async () => {
  await answerAfterDayBefore();
  const water = screen.getByRole('group', { name: 'How was your water?' });
  fireEvent.click(at(within(water).getAllByRole('button'), 0));
  window.history.back();
  await waitFor(() => expect(dayShown()).toBe('/daily/2026-03-14'));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('a typed date asks too, and the field shows the day on screen again (#534)', async () => {
  await answerOneCheck();
  const field = screen.getByLabelText('Choose date');
  fireEvent.change(field, { target: { value: '2026-03-02' } });
  await screen.findByRole('dialog', question);
  expect(field).toHaveValue('2026-03-15');
  fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
  expect(await screen.findByText('Monday, March 2, 2026')).toBeInTheDocument();
});

test.each([
  ['body', 'Weight (kg)', '70'],
  ['symptom', 'Add a pain or symptom', 'Headache'],
])('unsaved input in the %s form is asked about as well (#534)', async (_, label, value) => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        dayCard(url) ??
          new Response(
            JSON.stringify(
              url.startsWith('/api/body?')
                ? { records: [] }
                : url.startsWith('/api/body/')
                  ? { record: null }
                  : { today: '2026-03-15' },
            ),
          ),
      ),
    ),
  );
  open('/daily/2026-03-15');
  fireEvent.change(await screen.findByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('link', { name: 'Next day' }));
  await screen.findByRole('dialog', question);
  expect(screen.getByLabelText(label)).toHaveValue(value);
  expect(dayShown()).toBe('/daily/2026-03-15');
});

test('a chip outside the range stays disabled at the end of the range', async () => {
  health({ today: '2000-01-01' });
  open('/daily/2000-01-01');
  expect(await screen.findByRole('button', { name: 'Yesterday' })).toBeDisabled();
});
