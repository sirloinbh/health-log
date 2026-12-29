import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { toast } from './components/ui/sonner';
import { SymptomsCard } from './symptoms';
import { renderWithQuery } from './test/query';

// Made-up notes only: symptom text is medical detail (#380).
const date = '2026-11-04';
const dayOf = (...notes: string[]) => ({
  date,
  notes: notes.map((note, index) => ({ id: index + 1, note })),
});

type Reply = { status?: number; body?: unknown };
const server = (...replies: Reply[]) => {
  const fetchMock = vi.fn(() => {
    const { status = 200, body } = replies.shift() ?? {};
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
const call = (fetchMock: ReturnType<typeof server>, index: number) => {
  const [url, init] = fetchMock.mock.calls[index] as unknown as [string, RequestInit | undefined];
  return {
    url,
    method: init?.method ?? 'GET',
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
  };
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('shows the notes of the day, or says there are none', async () => {
  server({ body: dayOf('made-up headache', 'made-up cough') });
  renderWithQuery(<SymptomsCard date={date} />);
  const list = await screen.findByRole('list', { name: 'Symptom notes' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  expect(within(list).getByText('made-up headache')).toBeInTheDocument();
});

test('an empty day says so', async () => {
  server({ body: dayOf() });
  renderWithQuery(<SymptomsCard date={date} />);
  expect(await screen.findByText('No symptoms noted for this day.')).toBeInTheDocument();
});

test('a typed note is sent trimmed, the answer replaces the list and the field clears', async () => {
  vi.spyOn(toast, 'success').mockImplementation(() => '');
  const fetchMock = server({ body: dayOf() }, { status: 201, body: dayOf('made-up ache') });
  renderWithQuery(<SymptomsCard date={date} />);
  const field = await screen.findByLabelText('Add a pain or symptom');
  fireEvent.change(field, { target: { value: '  made-up ache ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await screen.findByText('made-up ache')).toBeInTheDocument();
  expect(call(fetchMock, 1)).toEqual({
    url: `/api/symptoms/${date}`,
    method: 'POST',
    body: { note: 'made-up ache' },
  });
  await waitFor(() => expect(field).toHaveValue(''));
});

test('an empty or over-long note is refused before sending', async () => {
  const fetchMock = server({ body: dayOf() });
  renderWithQuery(<SymptomsCard date={date} />);
  const field = await screen.findByLabelText('Add a pain or symptom');
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await screen.findByText('Enter the symptom')).toBeInTheDocument();
  fireEvent.change(field, { target: { value: 'x'.repeat(501) } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await screen.findByText('The note must be 500 characters or fewer')).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('a failed add says why, keeps the text and leaves the button enabled', async () => {
  server({ body: dayOf() }, { status: 500, body: { error: 'It is a server error' } });
  renderWithQuery(<SymptomsCard date={date} />);
  const field = await screen.findByLabelText('Add a pain or symptom');
  fireEvent.change(field, { target: { value: 'made-up ache' } });
  const add = screen.getByRole('button', { name: 'Add' });
  add.focus();
  fireEvent.click(add);
  expect(await screen.findByText('It is a server error')).toBeInTheDocument();
  expect(field).toHaveValue('made-up ache');
  expect(add).toBeEnabled();
  expect(add).toHaveFocus();
});

test('adding again after a failure sends the same key, and the next note a new one (#538)', async () => {
  vi.spyOn(toast, 'success').mockImplementation(() => '');
  const fetchMock = server(
    { body: dayOf() },
    { status: 502, body: { error: 'Bad gateway' } },
    { status: 201, body: dayOf('made-up ache') },
    { status: 201, body: dayOf('made-up ache', 'made-up ache') },
  );
  renderWithQuery(<SymptomsCard date={date} />);
  const field = await screen.findByLabelText('Add a pain or symptom');
  const add = () => fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  fireEvent.change(field, { target: { value: 'made-up ache' } });
  add();
  expect(await screen.findByText('Bad gateway')).toBeInTheDocument();
  add();
  await waitFor(() => expect(field).toHaveValue(''));
  fireEvent.change(field, { target: { value: 'made-up ache' } });
  add();
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
  const keys = [1, 2, 3].map((index) => {
    const [, init] = fetchMock.mock.calls[index] as unknown as [string, RequestInit];
    return new Headers(init.headers).get('Idempotency-Key');
  });
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
});

test('a note is edited in place with PUT and the new text shows', async () => {
  vi.spyOn(toast, 'success').mockImplementation(() => '');
  const fetchMock = server({ body: dayOf('made-up ache') }, { body: dayOf('ache, better now') });
  renderWithQuery(<SymptomsCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit note: made-up ache' }));
  fireEvent.change(screen.getByLabelText('Edit symptom'), {
    target: { value: 'ache, better now' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByLabelText('Edit symptom')).not.toBeInTheDocument());
  expect(screen.getByText('ache, better now')).toBeInTheDocument();
  expect(call(fetchMock, 1)).toEqual({
    url: `/api/symptoms/${date}/1`,
    method: 'PUT',
    body: { note: 'ache, better now' },
  });
});

test('a failed edit keeps the form open with the reason', async () => {
  server({ body: dayOf('made-up ache') }, { status: 500, body: { error: 'It is a server error' } });
  renderWithQuery(<SymptomsCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit note: made-up ache' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('It is a server error')).toBeInTheDocument();
  expect(screen.getByLabelText('Edit symptom')).toBeInTheDocument();
});

test('a note is deleted after a confirmation', async () => {
  vi.spyOn(toast, 'success').mockImplementation(() => '');
  const fetchMock = server({ body: dayOf('made-up ache') }, { body: dayOf() });
  renderWithQuery(<SymptomsCard date={date} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete note: made-up ache' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('No symptoms noted for this day.')).toBeInTheDocument();
  expect(call(fetchMock, 1)).toMatchObject({ url: `/api/symptoms/${date}/1`, method: 'DELETE' });
});

test('a failed load offers to try again', async () => {
  const fetchMock = server(
    { status: 400, body: { error: 'The date is not valid' } },
    { body: dayOf('made-up ache') },
  );
  renderWithQuery(<SymptomsCard date={date} />);
  expect(await screen.findByText('The date is not valid')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('made-up ache')).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
