import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import type { LabResult } from './lab-text';
import { preloadPages } from './pages';
import { at } from './test/at';
import { mainMenu } from './test/main-menu';
import { testQueryClient } from './test/query';
import type { Visit } from './visit-text';

// The pages are lazy chunks (#425); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// Made-up values only: no real result belongs in tests.
const high: LabResult = {
  id: 3,
  date: '2026-03-10',
  name: '가상콜레스테롤',
  value: 230,
  unit: 'mg/dL',
  refLow: 0,
  refHigh: 200,
  note: '가상 메모',
  visit: { id: 7, date: '2026-03-10', clinic: '가상내과' },
};
const plain: LabResult = {
  ...high,
  id: 4,
  name: '가상혈당',
  value: 90,
  unit: null,
  refLow: null,
  refHigh: null,
  note: null,
  visit: null,
};
const visit: Visit = {
  id: 7,
  date: '2026-03-10',
  clinic: '가상내과',
  reason: null,
  treatment: null,
  nextVisitOn: null,
};

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

const json = (body: object | null, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

const hemoglobin = { name: 'Hemoglobin', count: 2, latest: '2026-03-01' };

const serve = (labs: Handler, names = [hemoglobin]) => {
  const fetchMock = vi.fn((url: string, init?: RequestInit) =>
    Promise.resolve(
      url === '/api/labs/names'
        ? json({ names })
        : url.startsWith('/api/labs')
          ? labs(url, init)
          : url.startsWith('/api/visits')
            ? json({ visits: [visit], more: false })
            : json({ today: '2026-03-15' }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

// A new result starts on this device's today in Asia/Seoul; the clock is fixed for that.
const clockAt = (instant: string) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(instant));
};

const open = () => {
  window.history.replaceState(null, '', '/labs');
  render(<App queryClient={testQueryClient({ today: '2026-03-15' })} />);
};

const labCalls = (fetchMock: ReturnType<typeof serve>) =>
  fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/labs') && url !== '/api/labs/names');
const writes = (fetchMock: ReturnType<typeof serve>) =>
  labCalls(fetchMock).filter(([, init]) => (init?.method ?? 'GET') !== 'GET');
const sentBody = (call: unknown[]) => JSON.parse(String((call[1] as RequestInit).body)) as unknown;

const dialog = () => screen.getByRole('dialog');
const fill = (label: string, value: string) =>
  fireEvent.change(within(dialog()).getByLabelText(label), { target: { value } });

test('the main menu opens the page and each result shows its value, range and status', async () => {
  serve(() => json({ results: [high, plain], more: false }));
  window.history.replaceState(null, '', '/');
  render(<App />);
  const menu = mainMenu();
  fireEvent.click(within(menu).getByRole('link', { name: 'Lab results' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Lab results' })).toBeInTheDocument();

  const first = (await screen.findByRole('heading', { name: '가상콜레스테롤' })).closest(
    '[data-slot="card"]',
  ) as HTMLElement;
  expect(within(first).getByText('230 mg/dL')).toBeInTheDocument();
  expect(within(first).getByText('Above range')).toBeInTheDocument();
  expect(within(first).getByText('Reference 0 - 200 mg/dL')).toBeInTheDocument();
  expect(within(first).getByText('2026-03-10 가상내과')).toBeInTheDocument();
  const second = screen
    .getByRole('heading', { name: '가상혈당' })
    .closest('[data-slot="card"]') as HTMLElement;
  expect(within(second).getByText('90')).toBeInTheDocument();
  expect(within(second).queryByText(/Reference/)).not.toBeInTheDocument();
});

test('an empty list says so, and a search with no match says that instead', async () => {
  serve(() => json({ results: [], more: false }));
  open();
  expect(await screen.findByText('No test results recorded yet.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search by test name'), { target: { value: 'x' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  expect(await screen.findByText('No test result matches this search.')).toBeInTheDocument();
});

test('a new result is sent as typed with the visit link', async () => {
  clockAt('2026-03-15T03:00:00Z');
  const fetchMock = serve((_url, init) =>
    init?.method === 'POST' ? json(high, 201) : json({ results: [], more: false }),
  );
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Add test result' }));
  expect(within(dialog()).getByLabelText('Test date')).toHaveValue('2026-03-15');
  fill('Test name', '가상콜레스테롤');
  fill('Result', '230.5');
  fill('Unit', 'mg/dL');
  fill('Reference maximum', '200');
  await within(dialog()).findByRole('option', { name: '2026-03-10 가상내과' });
  fill('Clinic visit', '7');
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const post = at(writes(fetchMock), 0);
  expect(post[0]).toBe('/api/labs');
  expect(sentBody(post)).toEqual({
    date: '2026-03-15',
    name: '가상콜레스테롤',
    value: 230.5,
    unit: 'mg/dL',
    refLow: null,
    refHigh: 200,
    note: '',
    visitId: 7,
  });
});

test('Save again after a lost answer sends the same key, and the next result a new one (#538)', async () => {
  let posts = 0;
  const fetchMock = serve((_url, init) => {
    if (init?.method !== 'POST') return json({ results: [], more: false });
    posts += 1;
    if (posts === 1) return Promise.reject(new TypeError('Failed to fetch'));
    return posts === 2 ? json({ error: 'Bad gateway' }, 502) : json(high, 201);
  });
  open();
  const save = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));
  const add = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Add test result' }));
    fill('Test name', '가상콜레스테롤');
    fill('Result', '230.5');
    save();
  };
  await add();
  expect(await within(dialog()).findByRole('alert')).toHaveTextContent('Cannot reach the server');
  save();
  await waitFor(() => expect(within(dialog()).getByRole('alert')).toHaveTextContent('Bad gateway'));
  save();
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await add();
  await waitFor(() => expect(writes(fetchMock)).toHaveLength(4));
  const keys = writes(fetchMock).map(([, init]) =>
    new Headers(init?.headers).get('Idempotency-Key'),
  );
  expect(keys[0]).toBeTruthy();
  expect(keys.slice(0, 3)).toEqual([keys[0], keys[0], keys[0]]);
  expect(keys[3]).not.toBe(keys[0]);
});

test('a test name and unit already used are picked from a list (#352)', async () => {
  serve(() => json({ results: [{ ...high, name: 'Hemoglobin', unit: 'g/dL' }], more: false }));
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Add test result' }));
  const name = within(dialog()).getByLabelText('Test name');
  fireEvent.keyDown(name, { key: 'ArrowDown' });
  fireEvent.click(await within(dialog()).findByRole('option', { name: 'Hemoglobin' }));
  expect(name).toHaveValue('Hemoglobin');
  const unit = within(dialog()).getByLabelText('Unit');
  fireEvent.keyDown(unit, { key: 'ArrowDown' });
  fireEvent.click(await within(dialog()).findByRole('option', { name: 'g/dL' }));
  expect(unit).toHaveValue('g/dL');
});

test('invalid input is explained and never sent', async () => {
  const fetchMock = serve(() => json({ results: [], more: false }));
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Add test result' }));
  const save = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));

  save();
  expect(await within(dialog()).findByText('Enter the test name')).toBeInTheDocument();
  fill('Test name', '가상혈당');
  save();
  expect(await within(dialog()).findByText('Enter the result')).toBeInTheDocument();
  fill('Result', '-3');
  save();
  expect(await within(dialog()).findByText(/Result: enter digits only/)).toBeInTheDocument();
  fill('Result', '90');
  fill('Reference minimum', '120');
  fill('Reference maximum', '100');
  save();
  expect(
    await within(dialog()).findByText('The reference minimum cannot be above the maximum'),
  ).toBeInTheDocument();
  fill('Reference minimum', '1,5');
  save();
  expect(await within(dialog()).findByText(/Reference minimum: enter digits/)).toBeInTheDocument();
  fill('Reference minimum', '');
  fill('Reference maximum', '');
  fill('Test date', '');
  save();
  expect(await within(dialog()).findByText('Choose a test date')).toBeInTheDocument();
  expect(writes(fetchMock)).toHaveLength(0);
});

test('editing sends a PUT with the changed value', async () => {
  const fetchMock = serve((_url, init) =>
    init?.method === 'PUT' ? json(high) : json({ results: [high], more: false }),
  );
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit 가상콜레스테롤 2026-03-10' }));
  expect(within(dialog()).getByLabelText('Result')).toHaveValue('230');
  fill('Result', '210');
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const put = at(writes(fetchMock), 0);
  expect(put[0]).toBe('/api/labs/3');
  expect(sentBody(put)).toMatchObject({ value: 210, visitId: 7, refHigh: 200 });
});

test('deleting asks first, then removes the result', async () => {
  const fetchMock = serve((_url, init) =>
    init?.method === 'DELETE' ? json(null, 204) : json({ results: [high], more: false }),
  );
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 가상콜레스테롤 2026-03-10' }));
  expect(writes(fetchMock)).toHaveLength(0);
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Delete this test result?' })).getByRole('button', {
      name: 'Delete',
    }),
  );
  await waitFor(() => expect(writes(fetchMock)).toHaveLength(1));
  expect(at(writes(fetchMock), 0)[0]).toBe('/api/labs/3');
});

test('more results load after the ones shown', async () => {
  const fetchMock = serve((url) =>
    url.includes('offset=1')
      ? json({ results: [plain], more: false })
      : json({ results: [high], more: true }),
  );
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
  expect(await screen.findByRole('heading', { name: '가상혈당' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '가상콜레스테롤' })).toBeInTheDocument();
  expect(labCalls(fetchMock).map(([url]) => url)).toContain('/api/labs?q=&offset=1');
  expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
});

test('filters that match no loaded result still offer the next page (#542)', async () => {
  serve(
    (url) =>
      url.includes('offset=1')
        ? json({ results: [plain], more: false })
        : json({ results: [high], more: true }),
    [
      { name: high.name, count: 1, latest: high.date },
      { name: plain.name, count: 1, latest: plain.date },
    ],
  );
  open();
  await screen.findByRole('heading', { name: '가상콜레스테롤' });
  const tests = screen.getByRole('group', { name: 'Test name' });
  fireEvent.click(within(tests).getByRole('button', { name: plain.name }));
  expect(
    await screen.findByText(
      'No loaded test result matches these filters. Show more to look further back.',
    ),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
  expect(await screen.findByRole('heading', { name: '가상혈당' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
});

test('a failed read shows the reason and can be tried again', async () => {
  let calls = 0;
  // Only the list read fails first; the trend card reads its own paths.
  serve((url) =>
    url.startsWith('/api/labs?') && ++calls === 1
      ? json({ error: 'The database is not ready' }, 400)
      : json({ results: [plain], more: false }),
  );
  open();
  expect(await screen.findByText('The database is not ready')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: '가상혈당' })).toBeInTheDocument();
});

test('filter chips narrow the list by test and by range status, and clear again', async () => {
  serve(
    () => json({ results: [high, plain], more: false }),
    [
      { name: high.name, count: 1, latest: high.date },
      { name: plain.name, count: 1, latest: plain.date },
    ],
  );
  open();
  expect(await screen.findByRole('heading', { name: '가상콜레스테롤' })).toBeInTheDocument();
  const range = screen.getByRole('group', { name: 'Range' });
  fireEvent.click(within(range).getByRole('button', { name: 'No range' }));
  await waitFor(() =>
    expect(screen.queryByRole('heading', { name: '가상콜레스테롤' })).not.toBeInTheDocument(),
  );
  expect(screen.getByRole('heading', { name: '가상혈당' })).toBeInTheDocument();
  expect(screen.getByRole('list', { name: 'Active filters' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
  expect(await screen.findByRole('heading', { name: '가상콜레스테롤' })).toBeInTheDocument();

  const tests = screen.getByRole('group', { name: 'Test name' });
  fireEvent.click(within(tests).getByRole('button', { name: high.name }));
  fireEvent.click(within(range).getByRole('button', { name: 'Below range' }));
  expect(await screen.findByText('No test result matches these filters.')).toBeInTheDocument();
});
