import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderApp } from './renderApp';
import { resetBuffer } from '../search/resultsBuffer';

vi.mock('../api/client', () => ({
  apiBaseUrl: 'http://api.test',
  assertApiConfiguration: () => undefined,
}));

afterEach(() => vi.unstubAllGlobals());

// The expressions the screen asked the API for, in order.
function searchesMade() {
  const searches: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      let body: unknown = { courts: [] };
      if (url.pathname === '/decisions') {
        searches.push(url);
        body = { total: 0, page: 1, page_size: 20, results: [] };
      }
      if (url.pathname === '/exports/options') body = { max_decisions: 1000 };
      return new Response(JSON.stringify(body), {
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return searches;
}

const box = () => screen.getByRole('searchbox', { name: 'Pesquisar decisões' });

it('preserves the typed search expression', async () => {
  resetBuffer();
  const searches = searchesMade();
  renderApp('/', [], false);
  await userEvent.type(box(), 'dano moral in re ipsa');
  await userEvent.click(screen.getByRole('button', { name: 'Pesquisar' }));
  await waitFor(() => expect(searches).toHaveLength(1));
  expect(searches[0].searchParams.get('q')).toBe('dano moral in re ipsa');
  expect(box()).toHaveValue('dano moral in re ipsa');
});
