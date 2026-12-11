// Intestazione: la riga sotto il nome della casa dice se la lista è sincronizzata.
// Senza nessuna casa (es. dopo aver lasciato l'unica) non c'è nulla da sincronizzare:
// la riga non deve dire «Non connesso» mentre il server risponde.
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from '../src/App.svelte';
import { app, stopSync } from '../src/lib/store.svelte.js';
import { fakeServer, me } from './utils.js';

let cmp;

beforeEach(() => {
  localStorage.clear();
  app.me = null;
  app.live = false;
});

afterEach(() => {
  stopSync();
  if (cmp) unmount(cmp);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** @param {object} utente risposta di /api/me */
function apri(utente) {
  fakeServer((url) => {
    if (url === '/api/me') return { body: utente };
    if (url === '/api/poll') return { body: { householdId: utente.activeHouseholdId, list: 0, catalog: 0, history: 0, household: 0 } };
    if (url === '/api/catalog') return { body: { categories: [], products: [] } };
    return { body: [] };
  });
  cmp = mount(App, { target: document.body });
}

const nome = () => document.querySelector('.house-name')?.textContent;
const stato = () => document.querySelector('.sync')?.textContent ?? null;

test('senza nessuna casa la riga di stato non dice «Non connesso»', async () => {
  apri({ ...me(), households: [], activeHouseholdId: null });

  await vi.waitFor(() => expect(nome()).toBe('Nessuna casa'));
  flushSync();
  expect(stato()).toBeNull();
});

test('con una casa la riga di stato c\'è e dice «Aggiornata»', async () => {
  apri(me());

  await vi.waitFor(() => expect(stato()).toBe('Aggiornata'));
  expect(nome()).toBe('Casa Rossi');
});
