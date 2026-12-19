import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { App } from './app';
import { mainMenu } from './test/main-menu';
import { testQueryClient } from './test/query';

// Made-up values only.
const json = (body: object) => new Response(JSON.stringify(body), { status: 200 });

const serve = () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith('/api/medications')
          ? json({ today: '2026-03-15', current: [], upcoming: [], past: [] })
          : url.startsWith('/api/visits')
            ? json({ visits: [], more: false })
            : json({ today: '2026-03-15' }),
      ),
    ),
  );
};

const open = (path: string) => {
  window.history.replaceState(null, '', path);
  render(<App queryClient={testQueryClient({ today: '2026-03-15' })} />);
};

test('the main menu has one Clinic item and no Medication item', () => {
  serve();
  open('/');
  const menu = mainMenu();
  expect(within(menu).getByRole('link', { name: 'Clinic' })).toBeInTheDocument();
  expect(within(menu).queryByRole('link', { name: 'Medication' })).not.toBeInTheDocument();
});

test('the Clinic page shows the visits first, with a switch for the medicines in the address', async () => {
  serve();
  open('/visits');
  expect(await screen.findByRole('heading', { level: 1, name: 'Clinic' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Visits' })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Medications' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add visit' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('radio', { name: 'Medications' }));
  expect(await screen.findByRole('region', { name: 'Medications' })).toBeInTheDocument();
  expect(window.location.search).toBe('?view=medications');
  expect(screen.queryByRole('region', { name: 'Visits' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add medication' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('radio', { name: 'Visits' }));
  expect(await screen.findByRole('region', { name: 'Visits' })).toBeInTheDocument();
  expect(window.location.search).toBe('');
});

test('an address with view=medications opens the medicines', async () => {
  serve();
  open('/visits?view=medications');
  expect(await screen.findByRole('region', { name: 'Medications' })).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Medications' })).toBeChecked();
});

test('the old medication address opens the Clinic page', async () => {
  serve();
  open('/medications');
  expect(await screen.findByRole('heading', { level: 1, name: 'Clinic' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/visits');
  expect(window.location.search).toBe('?view=medications');
  expect(screen.getByRole('region', { name: 'Medications' })).toBeInTheDocument();
});

test('the old medication address keeps a visit link and opens the medicine dialog', async () => {
  serve();
  open('/medications?visit=7&date=2026-03-10');
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/visits');
});
