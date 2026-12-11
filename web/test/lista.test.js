// Lista: quantità di più prodotti e "Annulla" dopo aver tolto un prodotto.
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Lista from '../src/lib/Lista.svelte';
import { app } from '../src/lib/store.svelte.js';
import { fakeServer, listItem, me } from './utils.js';

let calls, cmp;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  calls = fakeServer((url) => ({ body: url === '/api/list' ? app.list : { ok: true } }));
  app.me = me();
  app.list = [listItem(1, 'Latte'), listItem(2, 'Burro')];
  app.catalog = { categories: [], products: [] };
  app.suggestions = [];
  cmp = mount(Lista, { target: document.body });
  flushSync();
});

afterEach(() => {
  unmount(cmp);
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const row = (name) => [...document.querySelectorAll('li')].find((li) => li.textContent.includes(name));

function typeQuantity(productName, value) {
  const input = row(productName).querySelector('input.qty');
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

const patches = () => calls.filter((c) => c.method === 'PATCH').map(({ url, body }) => ({ url, body }));

test('salva la quantità di ogni prodotto anche se si passa subito a un altro', async () => {
  typeQuantity('Latte', '2 l');
  typeQuantity('Burro', '1');
  await vi.advanceTimersByTimeAsync(700);

  expect(patches()).toEqual([
    { url: '/api/list/1', body: { quantity: '2 l' } },
    { url: '/api/list/2', body: { quantity: '1' } },
  ]);
});

test('mentre si scrive invia solo il valore finale', async () => {
  typeQuantity('Latte', '2');
  typeQuantity('Latte', '2 l');
  await vi.advanceTimersByTimeAsync(700);

  expect(patches()).toEqual([{ url: '/api/list/1', body: { quantity: '2 l' } }]);
});

test('"Annulla" rimette in lista il prodotto tolto, con la sua quantità', async () => {
  app.list[0].quantity = '2 l';
  flushSync();
  row('Latte').querySelector('button.del').click();
  await vi.waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.url === '/api/list/1')).toBe(true));
  expect(app.toast?.action?.label).toBe('Annulla');

  app.toast.action.fn();

  await vi.waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.url === '/api/list')).toBe(true));
  expect(calls.find((c) => c.method === 'POST' && c.url === '/api/list').body).toMatchObject({ product_id: 10, quantity: '2 l' });
});
