import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { App } from './app';

// #390: the top bar search finds this app's records and opens the screen of the one the owner picks.
afterEach(() => {
  vi.unstubAllGlobals();
});

test('a word from a saved record shows the record in the search and opens its screen', async () => {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      asked.push(url);
      if (url.startsWith('/api/search?')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              results: [
                { title: 'Oat milk', href: '/foods', kind: 'content', snippet: 'Food · Acme' },
              ],
            }),
          ),
        );
      }
      // The page the test starts on (Combos) lists nothing; /api/health answers the service date.
      return Promise.resolve(
        new Response(JSON.stringify({ today: '2026-11-10', combos: [], foods: [] })),
      );
    }),
  );
  window.history.replaceState(null, '', '/combos');
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Search this app' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Search this app' }), {
    target: { value: 'oat' },
  });
  const option = await screen.findByRole('option', { name: /Oat milk/ }, { timeout: 2000 });
  expect(asked).toContain('/api/search?q=oat');
  expect(option).toHaveTextContent('Food · Acme');
  expect(screen.getByRole('group', { name: 'Content' })).toBeInTheDocument();
  fireEvent.click(option);
  expect(window.location.pathname).toBe('/foods');
});
