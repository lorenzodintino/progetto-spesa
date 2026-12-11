import { describe, it, expect } from 'vitest';
import { createOutbox, isDefinitiveError, MAX_SERVER_ERRORS } from '../src/lib/outbox.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, data };
}
const err = (status) => Object.assign(new Error(`HTTP ${status}`), { status });

function setup(sendImpl, serverOk = () => false) {
  const storage = memoryStorage();
  const sent = [];
  const sizes = [];
  const outbox = createOutbox({
    storage,
    send: async (e) => { sent.push(e); if (sendImpl) await sendImpl(e, sent.length); },
    onChange: (n) => sizes.push(n),
    serverOk,
  });
  return { outbox, sent, sizes, storage };
}

describe('coda offline', () => {
  it('invia in ordine e si svuota', async () => {
    const { outbox, sent } = setup();
    outbox.enqueue({ op: 'add', body: { product_id: 1 }, hid: 1 });
    outbox.enqueue({ op: 'patch', id: 5, body: { status: 'taken' }, hid: 1 });
    const r = await outbox.flush();
    expect(r).toMatchObject({ sent: 2, discarded: 0, stopped: null });
    expect(sent.map((e) => e.op)).toEqual(['add', 'patch']);
    expect(outbox.size).toBe(0);
  });

  it('per lo stesso elemento tiene solo l\'ultima spunta, ma non tocca la quantità', async () => {
    const { outbox } = setup();
    outbox.enqueue({ op: 'patch', id: 5, body: { status: 'taken' }, hid: 1 });
    outbox.enqueue({ op: 'patch', id: 5, body: { quantity: '2' }, hid: 1 });
    outbox.enqueue({ op: 'patch', id: 5, body: { status: 'todo' }, hid: 1 });
    const q = outbox.read();
    expect(q).toHaveLength(2);
    expect(q.map((e) => e.body)).toEqual([{ quantity: '2' }, { status: 'todo' }]);
  });

  it.each([0, 401, 408, 429, 500, 502, 503])('errore temporaneo %i: si ferma e non perde nulla', async (status) => {
    const { outbox } = setup(async () => { throw err(status); });
    outbox.enqueue({ op: 'patch', id: 1, body: { status: 'taken' }, hid: 1 });
    outbox.enqueue({ op: 'patch', id: 2, body: { status: 'taken' }, hid: 1 });
    const r = await outbox.flush();
    expect(r.sent).toBe(0);
    expect(r.stopped).toBeTruthy();
    expect(outbox.size).toBe(2);
  });

  it.each([400, 403, 404, 409, 410])('errore definitivo %i: scarta quella voce e continua', async (status) => {
    const { outbox, sent } = setup(async (_e, n) => { if (n === 1) throw err(status); });
    outbox.enqueue({ op: 'delete', id: 1, hid: 1 });
    outbox.enqueue({ op: 'delete', id: 2, hid: 1 });
    const r = await outbox.flush();
    expect(r).toMatchObject({ sent: 1, discarded: 1 });
    expect(sent).toHaveLength(2);
    expect(outbox.size).toBe(0);
  });

  it('una voce che riceve sempre 5xx mentre il server risponde viene scartata e sblocca le altre', async () => {
    const { outbox, sent } = setup((e) => { if (e.id === 1) throw err(500); }, () => true);
    outbox.enqueue({ op: 'patch', id: 1, body: { status: 'taken' }, hid: 1 });
    outbox.enqueue({ op: 'patch', id: 2, body: { status: 'taken' }, hid: 1 });
    for (let i = 1; i < MAX_SERVER_ERRORS; i++) {
      expect((await outbox.flush()).stopped).toBeTruthy();
      expect(outbox.read()[0].fails).toBe(i);
    }
    const r = await outbox.flush();
    expect(r).toMatchObject({ sent: 1, failed: 1, stopped: null });
    expect(sent.filter((e) => e.id === 2)).toHaveLength(1);
    expect(outbox.size).toBe(0);
  });

  it('se il server è giù (poll fallito) i 5xx non fanno mai scartare nulla', async () => {
    const { outbox } = setup(async () => { throw err(503); }, () => false);
    outbox.enqueue({ op: 'patch', id: 1, body: { status: 'taken' }, hid: 1 });
    for (let i = 0; i < MAX_SERVER_ERRORS * 3; i++) await outbox.flush();
    expect(outbox.size).toBe(1);
  });

  it('senza rete i tentativi non si contano', async () => {
    const { outbox } = setup(async () => { throw err(0); }, () => true);
    outbox.enqueue({ op: 'patch', id: 1, body: { status: 'taken' }, hid: 1 });
    for (let i = 0; i < MAX_SERVER_ERRORS * 3; i++) await outbox.flush();
    expect(outbox.size).toBe(1);
    expect(outbox.read()[0].fails).toBeUndefined();
  });

  it('una spunta arrivata durante l\'invio della precedente non va persa', async () => {
    let release;
    const gate = new Promise((r) => { release = r; });
    const { outbox, sent } = setup(async (_e, n) => { if (n === 1) await gate; });
    outbox.enqueue({ op: 'patch', id: 7, body: { status: 'taken' }, hid: 1 });
    const flushing = outbox.flush();
    // mentre la prima è in volo, l'utente toglie la spunta allo stesso prodotto
    outbox.enqueue({ op: 'patch', id: 7, body: { status: 'todo' }, hid: 1 });
    release();
    await flushing;
    await outbox.flush();
    expect(sent.map((e) => e.body.status)).toEqual(['taken', 'todo']);
    expect(outbox.size).toBe(0);
  });

  it('flush contemporanei non inviano due volte', async () => {
    const { outbox, sent } = setup(async () => new Promise((r) => setTimeout(r, 5)));
    outbox.enqueue({ op: 'add', body: { product_id: 3 }, hid: 1 });
    await Promise.all([outbox.flush(), outbox.flush(), outbox.flush()]);
    expect(sent).toHaveLength(1);
  });

  it('voci salvate dalla versione precedente (senza uid) restano tutte e vengono inviate una per una', async () => {
    const storage = memoryStorage({
      'spesa:outbox': JSON.stringify([
        { op: 'patch', id: 1, body: { status: 'taken' }, hid: 1 },
        { op: 'patch', id: 2, body: { status: 'taken' }, hid: 1 },
      ]),
    });
    const sent = [];
    const outbox = createOutbox({ storage, send: async (e) => { sent.push(e.id); } });
    expect(outbox.read().every((e) => e.uid)).toBe(true);
    await outbox.flush();
    expect(sent).toEqual([1, 2]);
  });

  it('remove toglie le voci richieste', () => {
    const { outbox } = setup();
    outbox.enqueue({ op: 'add', body: { product_id: 1 }, hid: 1 });
    outbox.enqueue({ op: 'add', body: { product_id: 2 }, hid: 1 });
    outbox.remove((e) => e.op === 'add' && e.body.product_id === 1);
    expect(outbox.read().map((e) => e.body.product_id)).toEqual([2]);
  });

  it('dati corrotti nel telefono: coda vuota invece di un errore', () => {
    const outbox = createOutbox({ storage: memoryStorage({ 'spesa:outbox': '{rotto' }), send: async () => {} });
    expect(outbox.size).toBe(0);
  });

  it('classificazione degli errori', () => {
    expect(isDefinitiveError(404)).toBe(true);
    expect(isDefinitiveError(500)).toBe(false);
    expect(isDefinitiveError(0)).toBe(false);
    expect(isDefinitiveError(undefined)).toBe(false);
  });
});
