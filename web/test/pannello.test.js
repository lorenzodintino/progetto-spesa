// Pannello prodotto (U4): il fuoco entra nel pannello all'apertura. Sul campo del nome solo se è
// vuoto: con il nome già scritto (dalla ricerca o modificando un prodotto) sul telefono si aprirebbe
// la tastiera sopra i reparti e le emoji, che sono la cosa da scegliere.
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, test } from 'vitest';
import ProductSheet from '../src/lib/ProductSheet.svelte';
import { app } from '../src/lib/store.svelte.js';

let cmp;

beforeEach(() => {
  app.catalog = { categories: [{ id: 1, name: 'Frutta', icon: '🍎', aisle_order: 10 }], products: [] };
});

afterEach(() => {
  unmount(cmp);
  document.body.replaceChildren();
});

/** @param {import('../src/lib/types').ProductDraft} product */
function apri(product) {
  cmp = mount(ProductSheet, { target: document.body, props: { product, onclose: () => {} } });
  flushSync();
}

test('creando un prodotto senza nome il fuoco va sul nome', () => {
  apri({ name: '', category_id: null });

  expect(document.activeElement?.getAttribute('aria-label')).toBe('Nome del prodotto');
});

test('con il nome già scritto il fuoco va sul pannello, non sul campo (niente tastiera)', () => {
  apri({ name: 'Granita al gelso', category_id: null });

  expect(document.activeElement?.getAttribute('role')).toBe('dialog');
});
