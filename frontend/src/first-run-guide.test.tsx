import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { FirstRunGuide, SEEN_KEY } from './first-run-guide';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const answer = (saved: boolean, status = 200) =>
  new Response(
    JSON.stringify({
      settings: { timeZone: 'Asia/Seoul', weightUnit: 'kg', currency: 'KRW' },
      saved,
    }),
    { status },
  );

test('a user with saved settings keeps the app, with no guide', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(true)));
  render(<FirstRunGuide>the app</FirstRunGuide>);
  expect(screen.getByText('the app')).toBeInTheDocument();
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(screen.getByText('the app')).toBeInTheDocument();
});

test('Get started opens the app at once and saves the defaults the server answered', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(answer(false))
    .mockResolvedValueOnce(answer(true));
  vi.stubGlobal('fetch', fetchMock);
  render(<FirstRunGuide>the app</FirstRunGuide>);
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Welcome to Diet, Sleep and Health Log' }),
  ).toBeInTheDocument();
  // It asks for nothing, as no screen uses the settings yet (#549).
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Get started' }));
  expect(screen.getByText('the app')).toBeInTheDocument();
  expect(fetchMock.mock.calls[1]).toMatchObject(['/api/settings', { method: 'PUT' }]);
  const { body } = fetchMock.mock.calls[1]?.[1] as { body: string };
  expect(JSON.parse(body)).toEqual({
    timeZone: 'Asia/Seoul',
    weightUnit: 'kg',
    currency: 'KRW',
  });
});

test('the guide stays away in this browser even when the save fails', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(answer(false, vi.mocked(fetch).mock.calls.length === 2 ? 500 : 200)),
    ),
  );
  const { unmount } = render(<FirstRunGuide>the app</FirstRunGuide>);
  fireEvent.click(await screen.findByRole('button', { name: 'Get started' }));
  expect(screen.getByText('the app')).toBeInTheDocument();
  unmount();
  render(<FirstRunGuide>the app</FirstRunGuide>);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.getByText('the app')).toBeInTheDocument();
  expect(localStorage.getItem(SEEN_KEY)).toBe('1');
});

test('a failed load never blocks the app', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(false, 500)));
  render(<FirstRunGuide>the app</FirstRunGuide>);
  await waitFor(() => expect(screen.getByText('the app')).toBeInTheDocument());
});
