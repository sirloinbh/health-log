import { act, fireEvent, render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';

import { lazyPage } from './lib/lazy-page';
import { LoadBoundary, PageBoundary } from './load-boundary';

// React reports every caught failure on the console.
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const Loaded = () => <p>The page</p>;
const failure = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));

test('a page whose chunk fails offers a reload and keeps what is around it', async () => {
  const load = vi.fn(failure);
  const Page = lazyPage(load);
  const reload = vi.fn();
  render(
    <>
      <nav aria-label="Menu" />
      <PageBoundary path="/labs" reload={reload}>
        <Suspense fallback={null}>
          <Page />
        </Suspense>
      </PageBoundary>
    </>,
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('This page could not be shown');
  expect(screen.getByRole('navigation', { name: 'Menu' })).toBeInTheDocument();
  // The failure is shown, not tried again on its own without end.
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  expect(load).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
  expect(reload).toHaveBeenCalledTimes(1);
});

test('opening the page again after a failed load imports the chunk again', async () => {
  const load = vi.fn(() => Promise.resolve(Loaded)).mockImplementationOnce(failure);
  const Page = lazyPage(load);
  const at = (path: string) => (
    <PageBoundary path={path}>
      <Suspense fallback={null}>{path === '/labs' ? <Page /> : <p>Another page</p>}</Suspense>
    </PageBoundary>
  );
  const { rerender } = render(at('/labs'));
  await screen.findByRole('alert');
  rerender(at('/daily'));
  expect(await screen.findByText('Another page')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  rerender(at('/labs'));
  expect(await screen.findByText('The page')).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
});

test('a retry can fail again, and the next one still imports the chunk', async () => {
  const load = vi
    .fn(() => Promise.resolve(Loaded))
    .mockImplementationOnce(failure)
    .mockImplementationOnce(failure);
  const Part = lazyPage(load);
  render(
    <LoadBoundary fallback={(retry) => <button onClick={retry}>Try again</button>}>
      <Suspense fallback={null}>
        <Part />
      </Suspense>
    </LoadBoundary>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('The page')).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(3);
});
