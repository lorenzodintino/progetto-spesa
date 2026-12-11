// Lista: quantità di più prodotti, "Annulla" dopo aver tolto un prodotto, card dei suggerimenti.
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

/** @param {Partial<import('../src/lib/types').Suggestion>} s */
const suggestion = (s) => ({ id: 20, name: 'Yogurt', icon: '🥣', category_id: 1, times: 4, daysSince: 9, avgInterval: 7, due: true, score: 1, ...s });
// le righe piccole di ogni card dei suggerimenti, card per card
const suggestionLines = () => [...document.querySelectorAll('.sugg')].map((card) => [...card.querySelectorAll('.why')].map((w) => w.textContent.trim()));

test('la card dei suggerimenti mostra il ritmo e l\'ultima volta su due righe, così il testo sta nella card', () => {
  app.suggestions = [
    suggestion({ id: 20, name: 'Yogurt', due: true, avgInterval: 14, daysSince: 12 }),
    suggestion({ id: 21, name: 'Biscotti', due: false, avgInterval: null, times: 3, daysSince: 1 }),
  ];
  flushSync();

  expect(suggestionLines()).toEqual([
    ['ogni ~14 gg', '12 giorni fa'],
    ['3 volte', 'ieri'],
  ]);
});

test('un prodotto comprato una volta sola dice «1 volta», non «1 volte»', () => {
  app.suggestions = [suggestion({ due: false, avgInterval: null, times: 1, daysSince: 26 })];
  flushSync();

  expect(suggestionLines()).toEqual([['1 volta', '26 giorni fa']]);
});
