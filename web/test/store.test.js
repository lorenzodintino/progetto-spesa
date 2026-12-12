// Store: coda offline vista dall'app (gli errori del server, "Fine spesa", le modifiche lasciate
// dalla versione precedente). Le regole della coda da sola sono in outbox.test.js.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { api, app, finishShopping, flushOutbox, setStatus } from '../src/lib/store.svelte.js';
import { fakeServer, listItem, me, offline } from './utils.js';

const OUTBOX = 'spesa:outbox';
const queued = [
  { op: 'patch', id: 1, body: { status: 'taken' }, hid: 7, uid: 'a' },
  { op: 'patch', id: 2, body: { status: 'taken' }, hid: 7, uid: 'b' },
];
const outbox = () => JSON.parse(localStorage.getItem(OUTBOX) || '[]');
const patches = (calls) => calls.filter((c) => c.method === 'PATCH').map((c) => c.url);
const okServer = () => fakeServer((url) => ({ body: ['/api/list', '/api/suggestions'].includes(url) ? [] : { ok: true, count: 2 } }));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(OUTBOX, JSON.stringify(queued));
  app.me = me();
});

afterEach(() => vi.unstubAllGlobals());

test('scarta solo la modifica rifiutata in modo definitivo (404) e invia le altre', async () => {
  const calls = fakeServer((url) =>
    url === '/api/list/1' ? { status: 404, body: { error: 'Non trovato' } } : { body: url === '/api/list' ? [] : { ok: true } });

  await flushOutbox();

  expect(outbox()).toEqual([]);
  expect(patches(calls)).toEqual(['/api/list/1', '/api/list/2']);
});

test('una spunta che riceve un errore temporaneo dal server va in coda, non si perde', async () => {
  localStorage.clear();
  fakeServer(() => ({ status: 503, body: { error: 'Errore del server' } }));
  app.list = [listItem(5, 'Pane')];

  await setStatus(app.list[0], 'taken');

  expect(outbox()).toMatchObject([{ op: 'patch', id: 5, body: { status: 'taken' }, hid: 7 }]);
  expect(app.list[0].status).toBe('taken');
});

test('un errore del server senza spiegazione non dice che manca la connessione', async () => {
  // così risponde Vercel quando la funzione si blocca o supera il tempo massimo: testo, non JSON
  vi.stubGlobal('fetch', vi.fn(async () => new Response('A server error has occurred\n\nFUNCTION_INVOCATION_TIMEOUT', { status: 504 })));

  await expect(api('/list')).rejects.toMatchObject({ status: 504, message: 'Errore del server, riprova tra poco' });
});

test('fine spesa invia prima le spunte in coda', async () => {
  const calls = okServer();

  await finishShopping();

  const changes = calls.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.url}`);
  expect(changes).toEqual(['PATCH /api/list/1', 'PATCH /api/list/2', 'POST /api/list/finish']);
});

test('fine spesa senza rete non chiude la spesa e lo dice', async () => {
  const calls = fakeServer(offline);

  await expect(finishShopping()).rejects.toThrow(/spunte non ancora sincronizzate/);

  expect(calls.some((c) => c.url === '/api/list/finish')).toBe(false);
  expect(outbox()).toHaveLength(2);
});

test('le modifiche in coda lasciate dalla versione online (senza uid né casa) partono dopo l\'aggiornamento', async () => {
  // la versione online salvava le voci così; l'app aggiornata le trova all'avvio
  localStorage.setItem(OUTBOX, JSON.stringify([
    { op: 'patch', id: 1, body: { status: 'taken' } },
    { op: 'patch', id: 2, body: { status: 'taken' } },
  ]));
  const calls = okServer();
  vi.resetModules();
  const store = await import('../src/lib/store.svelte.js');
  store.app.me = me();

  await store.flushOutbox();

  expect(patches(calls)).toEqual(['/api/list/1', '/api/list/2']);
  const sentHeaders = vi.mocked(fetch).mock.calls.filter(([, o]) => o?.method === 'PATCH').map(([, o]) => o.headers);
  expect(sentHeaders.some((h) => 'x-household-id' in h)).toBe(false); // vale la casa attiva
  expect(outbox()).toEqual([]);
});

test('le voci della versione online con la casa ma senza uid partono verso la loro casa', async () => {
  // forma reale delle voci salvate dalla versione online: la casa c'è (hid), manca solo uid
  localStorage.setItem(OUTBOX, JSON.stringify([
    { op: 'patch', id: 1, body: { status: 'taken' }, hid: 7 },
    { op: 'add', body: { product_id: 30 }, hid: 7 },
  ]));
  const calls = okServer();
  vi.resetModules();
  const store = await import('../src/lib/store.svelte.js');
  store.app.me = me();

  await store.flushOutbox();

  expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(expect.arrayContaining(['PATCH /api/list/1', 'POST /api/list']));
  const inviate = vi.mocked(fetch).mock.calls.filter(([, o]) => o?.method === 'PATCH' || o?.method === 'POST').map(([, o]) => o.headers);
  expect(inviate.every((h) => h['x-household-id'] === '7')).toBe(true);
  expect(outbox()).toEqual([]);
});
