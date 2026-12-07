import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { BackupCard } from './backup';
import { at } from './test/at';
import { testQueryClient } from './test/query';

afterEach(() => vi.restoreAllMocks());

const mount = () => {
  const client = testQueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <BackupCard />
    </QueryClientProvider>,
  );
  return { invalidate };
};

const pick = (file: File) => {
  const input = screen.getByLabelText<HTMLInputElement>('Restore from a file');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
};

test('download saves the file the server sends', async () => {
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }),
  );
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const fetchMock = vi.fn(() => Promise.resolve(new Response('{"app":"health-log"}')));
  vi.stubGlobal('fetch', fetchMock);
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'Download backup' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Backup downloaded.'));
  expect(fetchMock).toHaveBeenCalledWith('/api/backup', expect.anything());
  expect(click).toHaveBeenCalledTimes(1);
});

test('restore sends nothing until the phrase is typed', async () => {
  const fetchMock = vi.fn(() => Promise.resolve(new Response('{"tables":{}}')));
  vi.stubGlobal('fetch', fetchMock);
  const { invalidate } = mount();
  pick(new File(['{"app":"health-log"}'], 'backup.json'));
  fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Type RESTORE'));
  expect(fetchMock).not.toHaveBeenCalled();
  expect(invalidate).not.toHaveBeenCalled();
});

test('restore posts the file after the phrase and refreshes every screen', async () => {
  const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
    Promise.resolve(new Response('{"tables":{}}')),
  );
  vi.stubGlobal('fetch', fetchMock);
  const { invalidate } = mount();
  pick(new File(['{"app":"health-log"}'], 'backup.json'));
  fireEvent.change(await screen.findByLabelText('Type RESTORE to confirm'), {
    target: { value: 'RESTORE' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Backup restored.'));
  const [url, init] = at(fetchMock.mock.calls, 0);
  expect(url).toBe('/api/backup/restore');
  expect(init?.method).toBe('POST');
  expect(init?.body).toBe('{"app":"health-log"}');
  expect(invalidate).toHaveBeenCalled();
});

test('a file that is not JSON is refused before any request', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  mount();
  pick(new File(['hello'], 'backup.json'));
  fireEvent.change(await screen.findByLabelText('Type RESTORE to confirm'), {
    target: { value: 'RESTORE' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
  await waitFor(() =>
    expect(screen.getByRole('alert')).toHaveTextContent('The file is not a JSON backup'),
  );
  expect(fetchMock).not.toHaveBeenCalled();
});

test('the server refusal is shown and nothing is refreshed', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(new Response('{"error":"tables.nope: unknown table"}', { status: 400 })),
    ),
  );
  const { invalidate } = mount();
  pick(new File(['{}'], 'backup.json'));
  fireEvent.change(await screen.findByLabelText('Type RESTORE to confirm'), {
    target: { value: 'RESTORE' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
  await waitFor(() =>
    expect(screen.getByRole('alert')).toHaveTextContent('tables.nope: unknown table'),
  );
  expect(invalidate).not.toHaveBeenCalled();
});
