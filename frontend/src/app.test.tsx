import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { preloadPages } from './pages';
import { findLive } from './test/live';
import { mainMenu } from './test/main-menu';
import { unexpectedRequest } from './test/requests';

// The pages are lazy chunks (#425); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// The settings page loads the goals along with it.
const noGoals = {
  today: '2026-10-26',
  week: { from: '2026-10-26', to: '2026-11-01' },
  current: { calories: null, protein: null, sober_days: null },
  history: [],
};

// The dashboard also shows what is coming up (#48).
const noReminders = { today: '2026-10-26', until: '2026-11-02', leadDays: 7, reminders: [] };

// The overview's report of the week of 2026-10-26, with nothing recorded.
const none = {
  calories: { days: 0, incompleteDays: 0, average: null },
  drinking: { days: 0, drinkingDays: 0 },
  smoking: { days: 0, smokingDays: 0 },
  diet: { days: 0, yes: 0 },
  water: { days: 0, yes: 0 },
  sleepGood: { days: 0, yes: 0, normal: 0, short: 0 },
};
const noScore = { days: 0, average: null };
const noGroup = { days: 0, mood: noScore, energy: noScore, stress: noScore };
const noReport = {
  period: 'week',
  current: { from: '2026-10-26', to: '2026-11-01', ...none },
  previous: { from: '2026-10-19', to: '2026-10-25', ...none },
  days: [],
  sleepAfterDrinking: {
    afterDrinking: { nights: 0, good: 0, normal: 0, short: 0 },
    afterNoDrinking: { nights: 0, good: 0, normal: 0, short: 0 },
  },
  sleepAfterCaffeine: {
    none: { nights: 0, good: 0, normal: 0, short: 0 },
    low: { nights: 0, good: 0, normal: 0, short: 0 },
    high: { nights: 0, good: 0, normal: 0, short: 0 },
  },
  conditionAfter: Object.fromEntries(
    ['shortSleep', 'drinking', 'muchSugar'].map((key) => [
      key,
      { with: noGroup, without: noGroup },
    ]),
  ),
  symptoms: { count: 0, notes: [] },
};

const noDrinks = { count: 0, amount: 0 };
const noIntake = {
  date: '2026-10-26',
  kinds: Object.fromEntries(
    ['coffee', 'tea', 'energy', 'other_caffeine'].map((kind) => [kind, noDrinks]),
  ),
  caffeineMg: 0,
};

// The first-run guide asks once at start (#499); a user who has saved their settings goes straight to the app.
const savedSettings = {
  settings: { timeZone: 'Asia/Seoul', weightUnit: 'kg', currency: 'KRW' },
  saved: true,
};

// The other reads the pages make. Anything else fails the test (#214).
const otherRead = (url: string) =>
  url === '/api/goals'
    ? noGoals
    : url === '/api/settings'
      ? savedSettings
      : url === '/api/reminders'
        ? noReminders
        : url.startsWith('/api/report?period=')
          ? noReport
          : url === '/api/meals/recent'
            ? { items: [] }
            : url.startsWith('/api/intake/')
              ? noIntake
              : url.startsWith('/api/symptoms/')
                ? { date: '2026-10-26', notes: [] }
                : null;

const answerOther = (url: string, init?: RequestInit) => {
  const body = otherRead(url);
  return body ? Promise.resolve(new Response(JSON.stringify(body))) : unexpectedRequest(url, init);
};

// Answers /api/health with `body` and `status`; the status is the server's alone, not the other reads'.
const health = (body: object, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) =>
      url === '/api/health'
        ? Promise.resolve(new Response(JSON.stringify(body), { status }))
        : answerOther(url, init),
    ),
  );

test('shows the server date from /api/health on the dashboard', async () => {
  health({ today: '2026-10-26' });
  window.history.replaceState(null, '', '/dashboard');
  render(<App />);
  expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
  expect(await screen.findByText('Server connected · 2026-10-26')).toBeInTheDocument();
});

test('reports a server error as an alert', async () => {
  health({ error: 'Cannot connect to the database' }, 503);
  render(<App />);
  expect(await findLive('alert')).toHaveTextContent('Cannot connect to the database');
});

// The shell renders three "Main menu" landmarks (CSS shows one per width): the phone's bottom tab bar, the rail and the sidebar.
const mainMenus = () => screen.getAllByRole('navigation', { name: 'Main menu', hidden: true });
const bottomBar = () => {
  const bar = mainMenus().find((nav) => nav.dataset['slot'] === 'bottom-tab-bar');
  if (!bar) throw new Error('No bottom tab bar');
  return bar;
};
test('each page has its own address and is marked in the main menu', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = mainMenu();
  fireEvent.click(within(menu).getByRole('link', { name: 'Settings' }));
  expect(window.location.pathname).toBe('/settings');
  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  expect(within(menu).getByRole('link', { name: 'Settings' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // Goals are set here (#45).
  expect(await screen.findByRole('heading', { level: 2, name: 'Goals' })).toBeInTheDocument();
});

test('the main menu follows the shared order: day log, Quick entry, ..., Dashboard, Level, Settings, with no Week or 12 weeks', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = mainMenu();
  const names = within(menu)
    .getAllByRole('link', { hidden: true })
    .map((link) => link.getAttribute('aria-label') ?? link.textContent);
  expect(names).toEqual([
    'Daily record',
    'Quick entry',
    'Clinic',
    'Dashboard',
    'Lab results',
    'Level',
    'Settings',
  ]);
  fireEvent.click(within(menu).getByRole('link', { name: 'Quick entry', hidden: true }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Quick entry' })).toBeInTheDocument();
  expect(await screen.findByRole('heading', { level: 2, name: 'What I ate' })).toBeInTheDocument();
});

test('on the phone the bottom tab bar holds four places and a More tab that opens the rest', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const bar = bottomBar();
  const tabs = within(bar)
    .getAllByRole('link', { hidden: true })
    .map((link) => link.textContent);
  expect(tabs).toEqual(['Daily record', 'Quick entry', 'Clinic', 'Dashboard']);
  // One tap on Quick entry opens it, and the tab is announced as the current page.
  fireEvent.click(within(bar).getByRole('link', { name: 'Quick entry', hidden: true }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Quick entry' })).toBeInTheDocument();
  expect(within(bar).getByRole('link', { name: 'Quick entry', hidden: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // More opens the menu sheet with Lab results, Level and Settings.
  fireEvent.click(within(bar).getByRole('button', { name: 'More', hidden: true }));
  const sheet = await screen.findByRole('dialog');
  for (const name of ['Lab results', 'Level', 'Settings']) {
    expect(within(sheet).getByRole('link', { name })).toBeInTheDocument();
  }
});

// Runs the app as the installed app (PWA) does: in the standalone display mode.
const installed = () =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(display-mode: standalone)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );

// Answers /api/health and leaves every other read pending: enough to see which page opens.
const healthOnly = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url === '/api/health'
        ? Promise.resolve(new Response(JSON.stringify({ today: '2026-10-26' })))
        : new Promise<Response>(() => {}),
    ),
  );

test('the start page is the day log, in the browser and in the installed app (#350)', async () => {
  healthOnly();
  render(<App />);
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Daily record' }),
  ).toBeInTheDocument();
  await waitFor(() => expect(window.location.pathname).toBe('/daily/2026-10-26'));
  cleanup();
  window.history.replaceState(null, '', '/');
  installed();
  render(<App />);
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Daily record' }),
  ).toBeInTheDocument();
  await waitFor(() => expect(window.location.pathname).toBe('/daily/2026-10-26'));
});

test('an old dashboard link at "/" goes to the dashboard with its period and date', async () => {
  health({ today: '2026-10-26' });
  window.history.replaceState(null, '', '/?period=week&date=2026-10-20');
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/dashboard');
  expect(window.location.search).toBe('?period=week&date=2026-10-20');
});

test('the old Week and 12-week addresses open the Dashboard on that period', async () => {
  health({ today: '2026-10-26' });
  window.history.replaceState(null, '', '/week');
  const { unmount } = render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
  expect(window.location.pathname + window.location.search).toBe('/dashboard?period=week');
  unmount();
  window.history.replaceState(null, '', '/weeks');
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
  expect(window.location.pathname + window.location.search).toBe('/dashboard?period=weeks12');
});

test('the installed app opened at another address stays there', async () => {
  installed();
  health({ today: '2026-10-26' });
  window.history.replaceState(null, '', '/settings');
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/settings');
});

test('an unknown address falls back to the start page', async () => {
  healthOnly();
  window.history.replaceState(null, '', '/no-such-page');
  render(<App />);
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Daily record' }),
  ).toBeInTheDocument();
  await waitFor(() => expect(window.location.pathname).toBe('/daily/2026-10-26'));
});

// Answers /api/health with each date in turn (the last one repeats), and the other pages' reads as above.
const days = (...todays: string[]) => {
  const healthCalls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url !== '/api/health') return answerOther(url, init);
      healthCalls.push(url);
      const today = todays[Math.min(healthCalls.length, todays.length) - 1];
      return Promise.resolve(new Response(JSON.stringify({ today })));
    }),
  );
  return healthCalls;
};

test('an app left open past midnight shows the new date within a minute', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const healthCalls = days('2026-10-26', '2026-10-27');
  window.history.replaceState(null, '', '/dashboard');
  render(<App />);
  expect(await screen.findByText('Server connected · 2026-10-26')).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(await screen.findByText('Server connected · 2026-10-27')).toBeInTheDocument();
  expect(healthCalls).toHaveLength(2);
});

test('coming back to the page checks the server again', async () => {
  const healthCalls = days('2026-10-26', '2026-10-27');
  window.history.replaceState(null, '', '/dashboard');
  render(<App />);
  expect(await screen.findByText('Server connected · 2026-10-26')).toBeInTheDocument();
  // Browsers fire it at the document, and it bubbles up to the window.
  act(() => {
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  });
  expect(await screen.findByText('Server connected · 2026-10-27')).toBeInTheDocument();
  expect(healthCalls).toHaveLength(2);
});

test('an answer without a date is reported instead of a blank date', async () => {
  health({});
  window.history.replaceState(null, '', '/dashboard');
  render(<App />);
  expect(await findLive('alert')).toHaveTextContent('Cannot check the server status');
});
