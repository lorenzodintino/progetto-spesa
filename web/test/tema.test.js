import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const KEY = 'spesa:tema';

// Un telefono finto: dice se preferisce il tema scuro e avvisa quando la preferenza cambia.
function phone(dark) {
  const listeners = [];
  const query = { matches: dark, addEventListener: (_type, fn) => listeners.push(fn) };
  vi.stubGlobal('matchMedia', () => query);
  return {
    switchTo(next) {
      query.matches = next;
      for (const fn of listeners) fn();
    },
  };
}

// Ogni import è un'app appena aperta.
async function openApp() {
  vi.resetModules();
  const tema = await import('../src/lib/tema.svelte.js');
  tema.initTheme();
  return tema;
}

const shown = () => document.documentElement.dataset.theme;

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.head.innerHTML = '<meta name="theme-color" content="#ffffff" />';
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('senza una scelta il tema segue quello del telefono, anche quando cambia', async () => {
  const p = phone(true);
  const { theme } = await openApp();
  expect(shown()).toBe('dark');
  expect(theme.value).toBe('dark');

  p.switchTo(false);
  expect(shown()).toBe('light');
  expect(theme.value).toBe('light');
});

test('il tema scelto resta riaprendo l\'app e il telefono non lo cambia più', async () => {
  const p = phone(false);
  const { toggleTheme } = await openApp();
  toggleTheme();
  expect(shown()).toBe('dark');
  expect(localStorage.getItem(KEY)).toBe('dark');

  await openApp();
  expect(shown()).toBe('dark');
  p.switchTo(true);
  p.switchTo(false);
  expect(shown()).toBe('dark');
});

test('tornando al tema del telefono l\'app riprende a seguirlo', async () => {
  const p = phone(false);
  const { toggleTheme } = await openApp();
  toggleTheme();
  toggleTheme();
  expect(shown()).toBe('light');
  expect(localStorage.getItem(KEY)).toBeNull();

  p.switchTo(true);
  expect(shown()).toBe('dark');
});

test('la barra del browser prende il colore del tema', async () => {
  phone(false);
  const { toggleTheme } = await openApp();
  expect(document.querySelector('meta[name="theme-color"]').content).toBe('#ffffff');
  toggleTheme();
  expect(document.querySelector('meta[name="theme-color"]').content).toBe('#16203d');
});
