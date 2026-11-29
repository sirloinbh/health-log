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
                {
                  title: 'Seoul Clinic',
                  href: '/visits',
                  kind: 'content',
                  snippet: 'Clinic · 2026-11-02',
                },
              ],
            }),
          ),
        );
      }
      // The page the test starts on (Lab results) lists nothing; /api/health answers the service date.
      return Promise.resolve(
        new Response(JSON.stringify({ today: '2026-11-10', results: [], more: false })),
      );
    }),
  );
  window.history.replaceState(null, '', '/labs');
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Search this app' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Search this app' }), {
    target: { value: 'seoul' },
  });
  const option = await screen.findByRole('option', { name: /Seoul Clinic/ }, { timeout: 2000 });
  expect(asked).toContain('/api/search?q=seoul');
  expect(option).toHaveTextContent('Clinic · 2026-11-02');
  expect(screen.getByRole('group', { name: 'Content' })).toBeInTheDocument();
  fireEvent.click(option);
  expect(window.location.pathname).toBe('/visits');
});
