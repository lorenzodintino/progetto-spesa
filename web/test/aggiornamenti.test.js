// P2: ogni quanto l'app chiede al server se è cambiato qualcosa. Ogni 3 secondi in ogni
// schermata mentre la si usa, così le modifiche degli altri arrivano subito; mai quando
// nessuno la usa, così il database può spegnersi.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { app, startSync, stopSync } from '../src/lib/store.svelte.js';
import { fakeServer, me } from './utils.js';

let pollTimes;
const polls = () => pollTimes.length;
const gaps = () => pollTimes.slice(1).map((t, i) => (t - pollTimes[i]) / 1000);
const wait = (ms) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  pollTimes = [];
  fakeServer((url) => {
    if (url !== '/api/poll') return { body: [] };
    pollTimes.push(Date.now());
    return { body: { householdId: 7, list: 0, catalog: 0, history: 0, household: 0 } };
  });
  app.me = me();
});

afterEach(() => {
  stopSync();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('mentre si usa l\'app chiede aggiornamenti ogni 3 secondi, anche se non cambia niente', async () => {
  startSync();
  await wait(0);
  await wait(60_000);

  expect(polls()).toBe(21);
  expect(new Set(gaps())).toEqual(new Set([3]));
});

test('dopo 10 minuti che nessuno tocca l\'app smette di chiedere, e riprende al primo tocco', async () => {
  startSync();
  await wait(0);
  await wait(10 * 60_000 + 3000);
  const beforePause = polls();

  await wait(30 * 60_000);
  expect(polls()).toBe(beforePause);

  window.dispatchEvent(new Event('pointerdown'));
  await wait(0);
  expect(polls()).toBe(beforePause + 1);
  await wait(3000);
  expect(polls()).toBe(beforePause + 2);
});

test('riaprendo l\'app dopo tanto tempo riprende subito a chiedere', async () => {
  startSync();
  await wait(0);
  await wait(60 * 60_000);
  const beforeReturn = polls();

  document.dispatchEvent(new Event('visibilitychange'));
  await wait(0);
  expect(polls()).toBe(beforeReturn + 1);
  await wait(3000);
  expect(polls()).toBe(beforeReturn + 2);
});
