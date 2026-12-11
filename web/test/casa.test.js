// Casa: uscita dall'account senza perdere modifiche offline, errori sempre mostrati.
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Casa from '../src/lib/Casa.svelte';
import { app } from '../src/lib/store.svelte.js';
import { fakeServer, me, offline } from './utils.js';

const OUTBOX = 'spesa:outbox';
const pendingTick = { op: 'patch', id: 1, body: { status: 'taken' }, hid: 7, uid: 'a' };
const outbox = () => JSON.parse(localStorage.getItem(OUTBOX) || '[]');

let cmp;

beforeEach(() => {
  localStorage.clear();
  app.me = me([{ id: 1, name: 'Anna' }, { id: 2, name: 'Bruno' }]);
  app.list = [];
  app.pending = 0;
  cmp = mount(Casa, { target: document.body });
  flushSync();
});

afterEach(() => {
  unmount(cmp);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text);

test('uscendo con modifiche non inviate e senza rete chiede conferma e, se annulli, non perde nulla', async () => {
  localStorage.setItem(OUTBOX, JSON.stringify([pendingTick]));
  const calls = fakeServer(offline);
  app.pending = 1; // come all'avvio dell'app, quando la coda viene letta dal telefono
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

  button('Esci').click();

  await vi.waitFor(() => expect(confirm).toHaveBeenCalled());
  expect(outbox()).toEqual([pendingTick]);
  expect(calls.some((c) => c.url === '/api/auth/logout')).toBe(false);
});

test('uscendo con modifiche non inviate e la rete disponibile le invia prima del logout', async () => {
  localStorage.setItem(OUTBOX, JSON.stringify([pendingTick]));
  const calls = fakeServer((url) => ({ body: url === '/api/list' ? [] : { ok: true } }));
  const confirm = vi.spyOn(window, 'confirm');
  vi.spyOn(console, 'error').mockImplementation(() => {}); // jsdom non implementa la navigazione

  button('Esci').click();

  await vi.waitFor(() => expect(calls.some((c) => c.url === '/api/auth/logout')).toBe(true));
  const urls = calls.map((c) => `${c.method} ${c.url}`);
  expect(urls.indexOf('PATCH /api/list/1')).toBeGreaterThanOrEqual(0);
  expect(urls.indexOf('PATCH /api/list/1')).toBeLessThan(urls.indexOf('POST /api/auth/logout'));
  expect(confirm).not.toHaveBeenCalled();
});

function submitForm(form) {
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}
function type(input, value) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}

const actions = {
  'crea casa': () => {
    const input = document.querySelector('input[placeholder="Es. Casa al mare"]');
    type(input, 'Casa al mare');
    submitForm(input.form);
  },
  'rinomina casa': () => {
    button('Rinomina').click();
    flushSync();
    const form = button('Salva').form;
    type(form.querySelector('input'), 'Casa Bianchi');
    submitForm(form);
  },
  'lascia casa': () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    button('Lascia la casa').click();
  },
  'crea invito': () => button('Invita qualcuno').click(),
};

test.each(Object.keys(actions))('%s senza rete mostra un messaggio invece di fallire in silenzio', async (name) => {
  fakeServer(offline);
  app.toast = null;

  actions[name]();

  await vi.waitFor(() => expect(app.toast?.msg).toBe('Serve la connessione per questa operazione'));
});
