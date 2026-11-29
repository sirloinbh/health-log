import { render, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { App } from './app';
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

test('the main menu has one Clinic item and no Medication item', async () => {
  serve();
  open('/');
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  expect(within(menu).getByRole('link', { name: 'Clinic' })).toBeInTheDocument();
  expect(within(menu).queryByRole('link', { name: 'Medication' })).not.toBeInTheDocument();
});

test('the Clinic page shows the visits and the medicines, each with its add button', async () => {
  serve();
  open('/visits');
  expect(await screen.findByRole('heading', { level: 1, name: 'Clinic' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Visits' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Medications' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add visit' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add medication' })).toBeInTheDocument();
});

test('the old medication address opens the Clinic page', async () => {
  serve();
  open('/medications');
  expect(await screen.findByRole('heading', { level: 1, name: 'Clinic' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/visits');
  expect(screen.getByRole('region', { name: 'Medications' })).toBeInTheDocument();
});

test('the old medication address keeps a visit link and opens the medicine dialog', async () => {
  serve();
  open('/medications?visit=7&date=2026-03-10');
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/visits');
});
