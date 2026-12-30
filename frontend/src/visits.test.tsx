import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { toastWithUndo } from './components/toasts/toasts';
import { toast } from './components/ui/sonner';
import { preloadPages } from './pages';
import { nextTask } from './test/answered';
import { at } from './test/at';
import { mainMenu } from './test/main-menu';
import { renderWithQuery, testQueryClient, write } from './test/query';
import { VisitsCard } from './visit-card';
import type { Visit } from './visit-text';
import { VisitsPage } from './visits';

// The undo toast is replaced so a test can end its window by hand.
vi.mock('./components/toasts/toasts', () => ({ toastWithUndo: vi.fn() }));

// The last undo toast asked for: `undo()` presses Undo, `expire()` lets its time run out.
const lastUndo = () => {
  const options = vi.mocked(toastWithUndo).mock.lastCall?.[0];
  if (!options) throw new Error('no undo toast was shown');
  return {
    message: options.message,
    undo: () => act(() => options.onUndo()),
    expire: () => act(() => options.onExpire?.()),
  };
};

// The pages are lazy chunks (#425); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// Made-up values only: no real visit belongs in tests.
const visit: Visit = {
  id: 7,
  date: '2026-03-10',
  clinic: '가상피부과',
  reason: '가상 기침',
  treatment: '가상 레이저',
  nextVisitOn: '2026-04-07',
};

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

const json = (body: object | null, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

/** `visits` answers /api/visits; anything else gets today's date. */
const serve = (visits: Handler) => {
  const fetchMock = vi.fn((url: string, init?: RequestInit) =>
    Promise.resolve(
      url.startsWith('/api/visits')
        ? visits(url, init)
        : url.startsWith('/api/medications')
          ? json({ today: '2026-03-15', current: [], upcoming: [], past: [] })
          : json({ today: '2026-03-15' }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

// The page already knows the server's date, so pressing a button at once fills it in.
const open = (path = '/visits') => {
  window.history.replaceState(null, '', path);
  render(<App queryClient={testQueryClient({ today: '2026-03-15' })} />);
};

const writes = (fetchMock: ReturnType<typeof serve>) =>
  fetchMock.mock.calls.filter(
    ([url, init]) => url.startsWith('/api/visits') && (init?.method ?? 'GET') !== 'GET',
  );

const sentBody = (call: readonly [string, (RequestInit | undefined)?]) =>
  JSON.parse(String(call[1]?.body)) as unknown;

const dialog = () => screen.getByRole('dialog');
const fill = (label: string, value: string) =>
  fireEvent.change(within(dialog()).getByLabelText(label), { target: { value } });

test('the main menu opens the clinic page, which lists visits with reason and treatment', async () => {
  serve(() => json({ visits: [visit], more: false }));
  window.history.replaceState(null, '', '/');
  render(<App />);
  const menu = mainMenu();
  fireEvent.click(within(menu).getByRole('link', { name: 'Clinic' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Clinic' })).toBeInTheDocument();

  const card = (await screen.findByText('가상피부과')).closest<HTMLElement>(
    '[data-slot=timeline-item]',
  )!;
  expect(within(card).getByText('Tuesday, March 10, 2026')).toBeInTheDocument();
  expect(within(card).getByText('가상 기침')).toBeInTheDocument();
  expect(within(card).getByText('가상 레이저')).toBeInTheDocument();
  expect(within(card).getByText('Tuesday, April 7, 2026')).toBeInTheDocument();
  expect(screen.getByText('1 visit')).toBeInTheDocument();
});

test('a new visit is sent with its reason and treatment, and a blank next appointment as nothing', async () => {
  let saved = false;
  const fetchMock = serve((_url, init) => {
    if (init?.method === 'POST') {
      saved = true;
      return json(visit, 201);
    }
    return json({ visits: saved ? [visit] : [], more: false });
  });
  open();
  expect(await screen.findByText('No clinic records')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add visit' }));
  // Today, as the server counts it, is where a new visit starts.
  expect(within(dialog()).getByLabelText('Visit date')).toHaveValue('2026-03-15');
  fill('Clinic name', '가상피부과');
  fill('Reason', '가상 기침');
  fill('Treatment', '가상 레이저');
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(await screen.findByText('가상피부과')).toBeInTheDocument();
  const post = at(writes(fetchMock), 0);
  expect(post[0]).toBe('/api/visits');
  expect(sentBody(post)).toEqual({
    date: '2026-03-15',
    clinic: '가상피부과',
    reason: '가상 기침',
    treatment: '가상 레이저',
    nextVisitOn: null,
  });
});

test('editing starts from the visit and saves to its address', async () => {
  const fetchMock = serve((_url, init) =>
    init?.method === 'PUT' ? json(visit) : json({ visits: [visit], more: false }),
  );
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit 2026-03-10 가상피부과' }));
  expect(within(dialog()).getByLabelText('Clinic name')).toHaveValue('가상피부과');
  expect(within(dialog()).getByLabelText('Reason')).toHaveValue('가상 기침');
  expect(within(dialog()).getByLabelText('Treatment')).toHaveValue('가상 레이저');
  expect(within(dialog()).getByLabelText('Next appointment')).toHaveValue('2026-04-07');
  fill('Treatment', '가상 관리');
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));

  await waitFor(() => expect(writes(fetchMock)).toHaveLength(1));
  const put = at(writes(fetchMock), 0);
  expect(put[0]).toBe('/api/visits/7');
  expect(put[1]?.method).toBe('PUT');
  expect(sentBody(put)).toMatchObject({ treatment: '가상 관리' });
});

// Each rule has its own case in visit-form.test.ts; this checks the dialog shows the reason.
test('what cannot be sent is explained in the dialog before anything is sent', async () => {
  const fetchMock = serve(() => json({ visits: [], more: false }));
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Add visit' }));
  const save = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));
  const said = async (text: string) =>
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(text);

  save();
  await said('Enter the clinic name');
  fill('Clinic name', '가상의원');
  fill('Next appointment', '2026-03-14');
  save();
  await said('The next appointment date cannot be before the visit date');
  fill('Next appointment', '');
  fill('Reason', '가'.repeat(301));
  save();
  await said('Reason must be 300 characters or fewer');
  expect(writes(fetchMock)).toHaveLength(0);
});

test('searching sends the encoded words and says when nothing matches', async () => {
  const fetchMock = serve((url) =>
    json({ visits: url.includes('q=100%25') ? [] : [visit], more: false }),
  );
  open();
  await screen.findByText('1 visit');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search clinic records' }), {
    target: { value: ' 100% ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  expect(await screen.findByText('No matching records')).toBeInTheDocument();
  expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/visits?q=100%25');
});

/** The Delete button people see, in the row; the swipe one with the same name sits behind it (#548) and is inert until a swipe opens the row (#586). */
const visibleDelete = async (name: string) => {
  const found = await screen.findAllByRole('button', { name: `Delete ${name}` });
  return found.find((button) => button.closest('[data-slot="swipe-to-delete-row"]'))!;
};
const swipeDelete = async (name: string) => {
  const found = await screen.findAllByRole('button', { name: `Delete ${name}` });
  return found.find((button) => !button.closest('[data-slot="swipe-to-delete-row"]'))!;
};
const deletes = [
  ['the button in the row', visibleDelete],
  ['the button behind the row', swipeDelete],
] as const;

test.each(deletes)(
  '%s: deleting hides the visit at once, offers Undo and deletes when the toast ends',
  async (_which, button) => {
    let deleted = false;
    const fetchMock = serve((_url, init) => {
      if (init?.method === 'DELETE') {
        deleted = true;
        return json(null, 204);
      }
      return json({ visits: deleted ? [] : [visit], more: false });
    });
    open();
    fireEvent.click(await button('2026-03-10 가상피부과'));

    expect(await screen.findByText('No clinic records')).toBeInTheDocument();
    expect(writes(fetchMock)).toHaveLength(0);
    const toastOptions = lastUndo();
    expect(toastOptions.message).toBe('Visit deleted');
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 2, name: 'Visits' })).toHaveFocus(),
    );

    toastOptions.expire();
    await waitFor(() => expect(writes(fetchMock)).toHaveLength(1));
    expect(at(writes(fetchMock), 0)[0]).toBe('/api/visits/7');
    expect(screen.getByText('No clinic records')).toBeInTheDocument();
  },
);

test('Undo brings the visit back and sends no delete', async () => {
  const fetchMock = serve(() => json({ visits: [visit], more: false }));
  open();
  fireEvent.click(await visibleDelete('2026-03-10 가상피부과'));
  expect(await screen.findByText('No clinic records')).toBeInTheDocument();

  lastUndo().undo();
  expect(await screen.findByText('가상피부과')).toBeInTheDocument();
  expect(writes(fetchMock)).toHaveLength(0);
});

test('a failed delete after the undo window puts the visit back with the reason', async () => {
  serve((_url, init) =>
    init?.method === 'DELETE'
      ? json({ error: 'The server could not delete it.' }, 500)
      : json({ visits: [visit], more: false }),
  );
  const error = vi.spyOn(toast, 'error');
  open();
  fireEvent.click(await visibleDelete('2026-03-10 가상피부과'));
  expect(await screen.findByText('No clinic records')).toBeInTheDocument();

  lastUndo().expire();
  await waitFor(() => expect(error).toHaveBeenCalled());
  expect(await screen.findByText('가상피부과')).toBeInTheDocument();
});

test('visits sit on a timeline under a heading for each month', async () => {
  const earlier: Visit = { ...visit, id: 6, date: '2026-02-20', clinic: '가상내과' };
  serve(() => json({ visits: [visit, earlier], more: false }));
  open();
  expect(await screen.findByRole('heading', { level: 3, name: /March 2026/ })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: /February 2026/ })).toBeInTheDocument();
  const march = screen.getByRole('heading', { level: 3, name: /March 2026/ }).closest('section');
  expect(within(march as HTMLElement).getByText('가상피부과')).toBeInTheDocument();
  expect(within(march as HTMLElement).queryByText('가상내과')).not.toBeInTheDocument();
});

/** Made-up visits served 20 to a page, as the server does; `list` can change between reads. */
const paged = (list: Visit[]) => (url: string) => {
  const offset = Number(new URL(url, 'http://test').searchParams.get('offset') ?? 0);
  return json({ visits: list.slice(offset, offset + 20), more: list.length > offset + 20 });
};
const manyVisits = (count = 21) =>
  Array.from({ length: count }, (_, index) => ({
    ...visit,
    id: 100 + index,
    clinic: `가상의원 ${index + 1}`,
  }));

test('saving a visit on the second page keeps both pages shown', async () => {
  const list = manyVisits();
  const fetchMock = serve((url, init) => {
    if (init?.method === 'PUT') {
      const edited = { ...at(list, 20), clinic: '가상의원 수정' };
      list[20] = edited;
      return json(edited);
    }
    return paged(list)(url);
  });
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Show more results' }));
  expect(await screen.findByText('21 visits')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Edit 2026-03-10 가상의원 21' }));
  fill('Clinic name', '가상의원 수정');
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('가상의원 수정')).toBeInTheDocument();
  expect(screen.getByText('21 visits')).toBeInTheDocument();
  expect(screen.getByText('가상의원 1')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Show more results' })).not.toBeInTheDocument();
  // The reload read page one again and then the page after it.
  const reads = fetchMock.mock.calls
    .map(([url]) => url)
    .filter((url) => url.startsWith('/api/visits?'));
  expect(reads.slice(-2)).toEqual(['/api/visits?q=', '/api/visits?q=&offset=20']);
});

test('adding a visit after loading more keeps every loaded visit shown', async () => {
  const list = manyVisits(40);
  serve((url, init) => {
    if (init?.method === 'POST') {
      list.unshift({ ...visit, id: 300, clinic: '가상의원 새' });
      return json(at(list, 0), 201);
    }
    return paged(list)(url);
  });
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Show more results' }));
  expect(await screen.findByText('40 visits')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Add visit' }));
  fill('Clinic name', '가상의원 새');
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));

  // Reading only as many as before would leave the old last visit behind "Show more results".
  expect(await screen.findByText('41 visits')).toBeInTheDocument();
  expect(screen.getByText('가상의원 40')).toBeInTheDocument();
});

test('deleting a visit on the second page reads both pages again', async () => {
  const list = manyVisits(41);
  serve((url, init) => {
    if (init?.method === 'DELETE') {
      list.splice(
        list.findIndex((item) => url.endsWith(`/${item.id}`)),
        1,
      );
      return json(null, 204);
    }
    return paged(list)(url);
  });
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Show more results' }));
  expect(await screen.findByText('Showing 40 visits. There are more.')).toBeInTheDocument();

  fireEvent.click(await visibleDelete('2026-03-10 가상의원 30'));
  lastUndo().expire();

  // 40 left, all read again: page one alone would say "Showing 20 visits".
  expect(await screen.findByText('40 visits')).toBeInTheDocument();
  expect(screen.getByText('가상의원 41')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { level: 2, name: '가상의원 30' })).not.toBeInTheDocument();
});

test('the daily link opens a new visit on its day', async () => {
  serve(() => json({ visits: [], more: false }));
  open('/visits?new=2026-03-02');
  expect(await screen.findByRole('dialog', { name: 'Record clinic visit' })).toBeInTheDocument();
  expect(within(dialog()).getByLabelText('Visit date')).toHaveValue('2026-03-02');
  expect(window.location.search).toBe('');
});

test('a failed save keeps the dialog, what was typed and the focus inside it', async () => {
  serve((_url, init) =>
    init?.method === 'POST'
      ? json({ error: 'Server error occurred' }, 500)
      : json({ visits: [], more: false }),
  );
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Add visit' }));
  fill('Clinic name', '가상의원');
  const save = within(dialog()).getByRole('button', { name: 'Save' });
  save.focus();
  fireEvent.click(save);
  expect(await within(dialog()).findByRole('alert')).toHaveTextContent('Server error occurred');
  expect(within(dialog()).getByLabelText('Clinic name')).toHaveValue('가상의원');
  expect(within(dialog()).getByRole('button', { name: 'Save' })).toHaveFocus();
});

test('Save again after a lost answer sends the same key, and the next visit a new one (#538)', async () => {
  let posts = 0;
  const fetchMock = serve((_url, init) => {
    if (init?.method !== 'POST') return json({ visits: [], more: false });
    posts += 1;
    if (posts === 1) return Promise.reject(new TypeError('Failed to fetch'));
    return posts === 2 ? json({ error: 'Bad gateway' }, 502) : json(visit, 201);
  });
  open();
  const save = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));
  const add = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Add visit' }));
    fill('Clinic name', '가상의원');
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

// The daily card.

const renderCard = (date = '2026-03-10') =>
  renderWithQuery(
    <MemoryRouter>
      <VisitsCard date={date} />
    </MemoryRouter>,
  );

test('the daily card shows the day’s visits and links to record one on that day', async () => {
  const fetchMock = serve(() => json({ visits: [visit], more: false }));
  renderCard();
  const list = await screen.findByRole('list', { name: 'Clinic visits on this day' });
  expect(within(list).getByText('가상피부과')).toBeInTheDocument();
  expect(within(list).getByText('Reason: 가상 기침')).toBeInTheDocument();
  expect(within(list).getByText('Treatment: 가상 레이저')).toBeInTheDocument();
  expect(at(fetchMock.mock.calls, 0)[0]).toBe('/api/visits?date=2026-03-10');
  expect(screen.getByRole('link', { name: 'Record a clinic visit for this day' })).toHaveAttribute(
    'href',
    '/visits?new=2026-03-10',
  );
  expect(screen.getByRole('link', { name: 'View clinic records' })).toHaveAttribute(
    'href',
    '/visits',
  );
});

test('a day without visits says so', async () => {
  serve(() => json({ visits: [], more: false }));
  renderCard();
  expect(await screen.findByText('No clinic visits on this day.')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'View clinic records' })).not.toBeInTheDocument();
});

test('trying again after a failed load moves focus to the card', async () => {
  const replies = [
    json({ error: 'Server error occurred' }, 500),
    json({ visits: [], more: false }),
  ];
  serve(() => replies.shift()!);
  renderCard();
  const again = await screen.findByRole('button', { name: 'Try again' });
  again.focus();
  fireEvent.click(again);
  expect(await screen.findByText('No clinic visits on this day.')).toBeInTheDocument();
  await waitFor(() =>
    expect(
      screen.getByRole('heading', { name: 'Clinic and medication' }).parentElement,
    ).toHaveFocus(),
  );
});

test('the daily card reads only after a visit save still on its way', async () => {
  let finish = () => {};
  // Set as the save settles, before the card can see it.
  let landed = false;
  void write(
    '/api/visits/',
    new Promise<void>((resolve) => {
      finish = resolve;
    }).then(() => {
      landed = true;
    }),
  );
  const landedAtRead: boolean[] = [];
  serve(() => {
    landedAtRead.push(landed);
    return json({ visits: [visit], more: false });
  });
  renderCard();
  // A card that did not wait would have read by the next task.
  await act(nextTask);
  finish();
  expect(
    await screen.findByRole('list', { name: 'Clinic visits on this day' }),
  ).toBeInTheDocument();
  expect(landedAtRead).toEqual([true]);
});

test('a daily link outside the daily range starts on today instead', async () => {
  serve(() => json({ visits: [], more: false }));
  open('/visits?new=1985-07-01');
  expect(await screen.findByRole('dialog', { name: 'Record clinic visit' })).toBeInTheDocument();
  await waitFor(() =>
    expect(within(dialog()).getByLabelText('Visit date')).toHaveValue('2026-03-15'),
  );
});

test('while a search is on its way, the next page waits, so two lists never mix', async () => {
  let finishSearch = () => {};
  const fetchMock = serve((url) => {
    if (url.includes('q=%EA%B0%80')) {
      return new Promise<Response>((resolve) => {
        finishSearch = () => resolve(json({ visits: [{ ...visit, id: 9 }], more: false }));
      });
    }
    return json({ visits: [visit], more: true });
  });
  open();
  const more = await screen.findByRole('button', { name: 'Show more results' });
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search clinic records' }), {
    target: { value: '가' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  await waitFor(() => expect(more).toHaveAttribute('aria-disabled', 'true'));
  fireEvent.click(more);
  expect(fetchMock.mock.calls.some(([url]) => url.includes('offset='))).toBe(false);
  finishSearch();
  expect(await screen.findByText('1 visit')).toBeInTheDocument();
});

// For the tests about waiting for the server's date: the app asks for it as it does when it opens.
const openAsking = (path: string) => {
  window.history.replaceState(null, '', path);
  render(<App />);
};

test('a daily link without a usable date waits for today, or opens blank if it cannot be had', async () => {
  let answerHealth = (_response: Response) => {};
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url.startsWith('/api/visits')
        ? Promise.resolve(json({ visits: [], more: false }))
        : new Promise<Response>((resolve) => (answerHealth = resolve)),
    ),
  );
  openAsking('/visits?new=1985-07-01');
  await screen.findByText('No clinic records');
  // Today is still being asked, so nothing opens on a blank date yet.
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  answerHealth(json({ today: '2026-03-15' }));
  expect(await screen.findByRole('dialog', { name: 'Record clinic visit' })).toBeInTheDocument();
  expect(within(dialog()).getByLabelText('Visit date')).toHaveValue('2026-03-15');
});

test('a daily link without a usable date still opens when the server cannot say what day it is', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith('/api/visits')
          ? json({ visits: [], more: false })
          : json({ error: 'Server error occurred' }, 500),
      ),
    ),
  );
  openAsking('/visits?new=garbage');
  expect(await screen.findByRole('dialog', { name: 'Record clinic visit' })).toBeInTheDocument();
  expect(within(dialog()).getByLabelText('Visit date')).toHaveValue('');
});

test('a visit saved on the clinic page reads the daily card again (#282)', async () => {
  const fetchMock = serve((url, init) =>
    init?.method === 'PUT' ? json(visit) : json({ visits: [visit], more: false }),
  );
  const dayReads = () =>
    fetchMock.mock.calls.filter(([url]) => url === '/api/visits?date=2026-03-10').length;
  renderWithQuery(
    <MemoryRouter>
      <VisitsCard date="2026-03-10" />
      <VisitsPage today="2026-03-15" />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Edit 2026-03-10 가상피부과' }));
  expect(dayReads()).toBe(1);
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(dayReads()).toBe(2));
});

test('a visit save that lands after leaving the clinic page still refreshes the daily card (#282)', async () => {
  let finish: () => void = () => {};
  const fetchMock = serve((url, init) =>
    init?.method === 'PUT'
      ? new Promise<Response>((resolve) => (finish = () => resolve(json(visit))))
      : json({ visits: [visit], more: false }),
  );
  const dayReads = () =>
    fetchMock.mock.calls.filter(([url]) => url === '/api/visits?date=2026-03-10').length;
  const card = renderWithQuery(
    <MemoryRouter>
      <VisitsCard date="2026-03-10" />
    </MemoryRouter>,
  );
  await screen.findByRole('list', { name: 'Clinic visits on this day' });
  card.unmount();
  const page = renderWithQuery(
    <MemoryRouter>
      <VisitsPage today="2026-03-15" />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Edit 2026-03-10 가상피부과' }));
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(writes(fetchMock)).toHaveLength(1));
  // Back to the day while the save is on its way: the page and its dialog are gone.
  page.unmount();
  finish();
  renderWithQuery(
    <MemoryRouter>
      <VisitsCard date="2026-03-10" />
    </MemoryRouter>,
  );
  // The day was read under half a minute ago, but the save changed it.
  await waitFor(() => expect(dayReads()).toBe(2));
});
