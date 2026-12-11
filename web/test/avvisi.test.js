// Avvisi in basso: «Aggiorna» (che non si chiude da solo) non si perde sotto un avviso breve, e nella
// schermata Spesa gli avvisi salgono sopra «Fine spesa» e la sua conferma invece di coprirli.
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Spesa from '../src/lib/Spesa.svelte';
import { app, closeToast, toast } from '../src/lib/store.svelte.js';
import { listItem, me } from './utils.js';

const aggiorna = { label: 'Aggiorna', fn: () => {} };
const nuovaVersione = () => toast('È disponibile una nuova versione', { ms: 0, action: aggiorna });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  // chiude l'avviso breve e poi quello che resta, così il test dopo parte pulito
  closeToast();
  closeToast();
  vi.useRealTimers();
});

test('dopo un avviso breve torna «Aggiorna»', () => {
  nuovaVersione();
  toast('Spesa conclusa: 3 prodotti nello storico');
  expect(app.toast?.msg).toBe('Spesa conclusa: 3 prodotti nello storico');

  vi.advanceTimersByTime(2600);

  expect(app.toast?.msg).toBe('È disponibile una nuova versione');
  expect(app.toast?.action?.label).toBe('Aggiorna');
});

test('toccando «Annulla» di un avviso breve torna «Aggiorna»', () => {
  nuovaVersione();
  toast('Latte tolto', { action: { label: 'Annulla', fn: () => {} } });

  closeToast(); // App chiude l'avviso prima di eseguire l'azione

  expect(app.toast?.action?.label).toBe('Aggiorna');
});

test('toccando «Aggiorna» l\'avviso sparisce e non torna più', () => {
  nuovaVersione();
  closeToast();
  expect(app.toast).toBeNull();

  toast('Spesa conclusa: 3 prodotti nello storico');
  vi.advanceTimersByTime(2600);

  expect(app.toast).toBeNull();
});

test('senza avvisi che restano, un avviso breve si chiude e basta', () => {
  toast('Spesa conclusa: 3 prodotti nello storico');
  vi.advanceTimersByTime(2600);

  expect(app.toast).toBeNull();
});

const toastBottom = () => document.documentElement.style.getPropertyValue('--toast-bottom');

test('con «Fine spesa» in basso gli avvisi salgono sopra il pulsante, e tornano giù lasciando la schermata', () => {
  app.me = me();
  app.list = [listItem(1, 'Latte', { status: 'taken' })];
  const cmp = mount(Spesa, { target: document.body, props: { goToList: () => {} } });
  flushSync();

  // jsdom non misura gli elementi (altezza 0): resta lo spazio fra il fondo, «Fine spesa» e l'avviso
  expect(toastBottom()).toBe('32px');

  unmount(cmp);
  document.body.replaceChildren();
  expect(toastBottom()).toBe('');
});

test('senza prodotti presi non c\'è «Fine spesa» e gli avvisi restano al loro posto', () => {
  app.me = me();
  app.list = [listItem(1, 'Latte')];
  const cmp = mount(Spesa, { target: document.body, props: { goToList: () => {} } });
  flushSync();

  expect(toastBottom()).toBe('');

  unmount(cmp);
  document.body.replaceChildren();
});
