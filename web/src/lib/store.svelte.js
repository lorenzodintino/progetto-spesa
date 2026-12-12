// Stato globale dell'app, chiamate API, sincronizzazione e coda offline.
import { createOutbox } from './outbox.js';

/** @typedef {import('./types').AppState} AppState */
/** @typedef {import('./types').ListItem} ListItem */
/** @typedef {import('./types').OutboxEntry} OutboxEntry */
/** @typedef {import('./types').ToastAction} ToastAction */
/** @typedef {{ id: number, name: string, icon: string, category_id?: number }} ProductRef */

/** @type {AppState} */

export const app = $state({
  me: null,            // { user, households, activeHouseholdId }
  loading: true,
  list: [],
  catalog: { categories: [], products: [] },
  suggestions: [],
  history: [],
  online: navigator.onLine,
  live: false,         // ultima sincronizzazione riuscita
  pending: 0,          // modifiche in coda offline
  toast: null,         // { msg, action?: { label, fn } }
});

/** Messaggio leggibile da un errore qualsiasi @param {unknown} e */
export const errorMessage = (e) => (e instanceof Error ? e.message : String(e));
/** Codice HTTP di un errore (0 = rete assente) @param {unknown} e */
export const errorStatus = (e) => (e instanceof ApiError ? e.status : -1);

export class ApiError extends Error {
  /** @param {number} status 0 = rete assente @param {string} message */
  constructor(status, message) { super(message); this.status = status; }
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown, hid?: number | null }} [options]
 * @returns {Promise<any>}
 */

export async function api(path, { method = 'GET', body, hid } = {}) {
  let res;
  // x-requested-with: protezione CSRF lato server per le richieste che modificano dati
  /** @type {Record<string, string>} */
  const headers = { 'x-requested-with': 'spesa' };
  if (body) headers['content-type'] = 'application/json';
  if (hid) headers['x-household-id'] = String(hid);
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'Sei offline');
  }
  const data = await res.json().catch(() => ({}));
  // 5xx senza spiegazione (es. la funzione di Vercel si blocca): il server è stato raggiunto, la rete va bene
  if (!res.ok) throw new ApiError(res.status, data.error || (res.status >= 500 ? 'Errore del server, riprova tra poco' : 'Errore'));
  return data;
}

// Messaggio in basso. Con action mostra un pulsante (es. "Annulla"); ms = 0 non si chiude da solo e resta
// sotto gli altri: un messaggio breve lo copre per qualche secondo, poi torna (es. «Aggiorna» per una
// versione nuova). Sparisce solo quando lo si tocca.
/** @type {ReturnType<typeof setTimeout> | undefined} */
let toastTimer;
/** @type {import('./types').Toast | null} messaggio che resta finché non si tocca */
let stickyToast = null;
let showingSticky = false;
/** @param {string} msg @param {{ action?: ToastAction, ms?: number }} [options] */
export function toast(msg, { action, ms = action ? 5000 : 2600 } = {}) {
  clearTimeout(toastTimer);
  app.toast = { msg, action };
  showingSticky = !ms;
  if (ms) toastTimer = setTimeout(closeToast, ms);
  else stickyToast = { msg, action };
}
export function closeToast() {
  clearTimeout(toastTimer);
  if (showingSticky) stickyToast = null;
  app.toast = stickyToast && { ...stickyToast };
  showingSticky = !!stickyToast;
}

// ---------- cache locale (per aprire l'app senza rete) ----------
/** @param {string} k */
const cacheKey = (k) => `spesa:${app.me?.activeHouseholdId}:${k}`;
/** @param {string} k @param {unknown} v */
function save(k, v) { try { localStorage.setItem(cacheKey(k), JSON.stringify(v)); } catch { /* spazio pieno */ } }
/**
 * @template T
 * @param {string} k @param {T} fallback @returns {T}
 */
function load(k, fallback) {
  try { return JSON.parse(localStorage.getItem(cacheKey(k)) ?? 'null') ?? fallback; } catch { return fallback; }
}
// Toglie i dati salvati sul telefono (al logout). La coda offline si tiene se non è vuota.
export function clearLocalData({ keepOutbox = false } = {}) {
  for (const k of Object.keys(localStorage)) {
    if (k.startsWith('spesa:') && !(keepOutbox && k === 'spesa:outbox')) localStorage.removeItem(k);
  }
}

// ---------- coda offline ----------
// la modifica è legata alla casa in cui è nata (header X-Household-Id)
/** @param {OutboxEntry} e */
function send(e) {
  if (e.op === 'patch') return api(`/list/${e.id}`, { method: 'PATCH', body: e.body, hid: e.hid });
  if (e.op === 'add') return api('/list', { method: 'POST', body: e.body, hid: e.hid });
  if (e.op === 'delete') return api(`/list/${e.id}`, { method: 'DELETE', hid: e.hid });
  return Promise.resolve();
}
// serverOk: l'ultimo poll è riuscito, quindi un 5xx ripetuto dipende da quella modifica e non dal server
const outbox = createOutbox({ storage: localStorage, send, onChange: (n) => (app.pending = n), serverOk: () => app.live });
app.pending = outbox.size;

export async function flushOutbox() {
  if (!outbox.size) return;
  const r = await outbox.flush();
  if (r.discarded) toast(`${r.discarded} modific${r.discarded === 1 ? 'a non valida è stata scartata' : 'he non valide sono state scartate'}`);
  if (r.failed) toast(`${r.failed} modific${r.failed === 1 ? 'a non è stata accettata' : 'he non sono state accettate'} dal server dopo vari tentativi: controlla la lista`);
  if (!outbox.size) await refreshList();
}

// Esegue subito se si può, altrimenti mette in coda. La UI è già aggiornata da chi chiama.
/** @param {OutboxEntry} entry */
async function mutate(entry) {
  entry.hid = app.me?.activeHouseholdId;
  if (outbox.size) { outbox.enqueue(entry); return flushOutbox(); } // rispetta l'ordine
  try {
    await send(entry);
  } catch (e) {
    const err = /** @type {ApiError} */ (e);
    if (err.status === 0 || err.status === 401 || err.status === 429 || err.status >= 500) {
      outbox.enqueue(entry);
      toast(err.status === 0 ? 'Offline: sincronizzo appena torna la rete' : 'Salvato sul telefono: sincronizzo appena possibile');
      return;
    }
    toast(err.message);
    await refreshList();
  }
}

// ---------- caricamento dati ----------
export async function loadMe() {
  try {
    app.me = await api('/me');
  } catch (e) {
    if (/** @type {ApiError} */ (e).status === 401) app.me = null;
    else app.me = JSON.parse(localStorage.getItem('spesa:me') || 'null'); // offline o server non raggiungibile
  }
  if (app.me) localStorage.setItem('spesa:me', JSON.stringify(app.me));
  else localStorage.removeItem('spesa:me');
  app.loading = false;
}

export async function refreshList() {
  try {
    /** @type {ListItem[]} */
    const rows = await api('/list');
    // quantità che si stanno ancora scrivendo: non sovrascriverle con il valore del server
    for (const r of rows) if (pendingQty.has(r.product_id)) r.quantity = pendingQty.get(r.product_id) ?? r.quantity;
    app.list = rows;
    save('list', app.list);
  } catch (e) {
    if (/** @type {ApiError} */ (e).status === 0) app.list = load('list', app.list);
  }
}
export async function refreshCatalog() {
  try { app.catalog = await api('/catalog'); save('catalog', app.catalog); }
  catch (e) { if (/** @type {ApiError} */ (e).status === 0) app.catalog = load('catalog', app.catalog); }
}
export async function refreshSuggestions() {
  try { app.suggestions = await api('/suggestions'); } catch { /* non indispensabili */ }
}
export async function refreshHistory() {
  try { app.history = await api('/history'); } catch { /* resta quello che c'è */ }
}

export async function loadHousehold() {
  if (!app.me?.activeHouseholdId) {
    // nessuna casa (es. dopo aver lasciato l'unica): niente da caricare
    stopSync();
    app.list = []; app.catalog = { categories: [], products: [] }; app.suggestions = []; app.history = [];
    return;
  }
  app.list = load('list', []);
  app.catalog = load('catalog', { categories: [], products: [] });
  await Promise.all([refreshList(), refreshCatalog(), refreshSuggestions()]);
  startSync();
  flushOutbox();
}

/** @param {number} id */
export async function switchHousehold(id) {
  await flushPending();
  await api('/households/active', { method: 'POST', body: { id } });
  await loadMe();
  app.history = [];
  await loadHousehold();
}

// ---------- azioni sulla lista ----------
/** @param {ListItem} item */
const isTmp = (item) => String(item.id).startsWith('tmp-');

/** @param {ListItem} item @param {'todo' | 'taken'} status */
export function setStatus(item, status) {
  item.status = status;
  item.taken_at = status === 'taken' ? new Date().toISOString() : null;
  save('list', app.list);
  // elemento aggiunto offline e non ancora sul server: ripeti l'aggiunta con lo stato giusto
  if (isTmp(item)) return mutate({ op: 'add', body: { product_id: item.product_id, quantity: item.quantity, status } });
  return mutate({ op: 'patch', id: item.id, body: { status } });
}

/** @param {ListItem} item @param {string} quantity */
function setQuantity(item, quantity) {
  if (isTmp(item)) return mutate({ op: 'add', body: { product_id: item.product_id, quantity, status: item.status } });
  return mutate({ op: 'patch', id: item.id, body: { quantity } });
}

// Quantità: si salva 600 ms dopo l'ultimo tasto, con un timer per ogni prodotto
/** @type {Map<number, string>} product_id -> valore non ancora inviato */
const pendingQty = new Map();
/** @type {Map<number, ReturnType<typeof setTimeout>>} */
const qtyTimers = new Map();
/** @param {ListItem} item @param {string} value */
export function typeQuantity(item, value) {
  item.quantity = value;
  save('list', app.list);
  const pid = item.product_id;
  pendingQty.set(pid, value);
  clearTimeout(qtyTimers.get(pid));
  qtyTimers.set(pid, setTimeout(() => sendQuantity(pid), 600));
}
/** @param {number} pid */
function sendQuantity(pid) {
  clearTimeout(qtyTimers.get(pid));
  qtyTimers.delete(pid);
  if (!pendingQty.has(pid)) return;
  const value = /** @type {string} */ (pendingQty.get(pid));
  pendingQty.delete(pid);
  const item = app.list.find((i) => i.product_id === pid); // l'oggetto può essere stato sostituito
  if (item) return setQuantity(item, value);
}
// Invia subito tutto ciò che è in attesa (prima di chiudere la spesa, uscire, cambiare casa)
export async function flushPending() {
  await Promise.all([...pendingQty.keys()].map(sendQuantity));
  await flushOutbox();
}

/** @param {ListItem} item */
export function removeItem(item) {
  app.list = app.list.filter((i) => i.id !== item.id);
  save('list', app.list);
  pendingQty.delete(item.product_id);
  clearTimeout(qtyTimers.get(item.product_id));
  if (isTmp(item)) {
    // mai arrivato al server: basta togliere le aggiunte ancora in coda
    const hid = app.me?.activeHouseholdId;
    outbox.remove((e) => e.op === 'add' && e.hid === hid && e.body.product_id === item.product_id);
    return;
  }
  return mutate({ op: 'delete', id: item.id });
}

// Toglie dalla lista con la possibilità di annullare
/** @param {ListItem} item */
export function removeWithUndo(item) {
  const { product_id, name, icon, category_id, quantity } = item;
  removeItem(item);
  toast(`${name} tolto dalla lista`, {
    action: { label: 'Annulla', fn: () => addProduct({ id: product_id, name, icon, category_id }, quantity) },
  });
}

/** @param {ProductRef} product @param {string} [quantity] */
export async function addProduct(product, quantity = '') {
  const known = app.catalog.products.find((p) => p.id === product.id);
  product = known ?? product;
  const existing = app.list.find((i) => i.product_id === product.id);
  if (existing) {
    if (existing.status === 'taken') existing.status = 'todo';
    if (quantity) existing.quantity = quantity;
  } else {
    const cat = app.catalog.categories.find((c) => c.id === product.category_id);
    app.list.push({
      id: `tmp-${product.id}`, product_id: product.id, name: product.name, icon: product.icon,
      quantity, status: 'todo', category: cat?.name, category_icon: cat?.icon,
      category_id: product.category_id ?? 0, aisle_order: cat?.aisle_order ?? 9999, added_by: app.me?.user.name,
    });
  }
  save('list', app.list);
  app.suggestions = app.suggestions.filter((s) => s.id !== product.id);
  await mutate({ op: 'add', body: { product_id: product.id, quantity } });
  if (!outbox.size) await refreshList(); // prende l'id vero dal server
  // prodotto eliminato e rimesso in lista (es. dallo storico): il server lo rimette nel catalogo
  if (!known && !outbox.size) await refreshCatalog();
}

export async function finishShopping() {
  // prima tutte le spunte: altrimenti il server chiuderebbe la spesa senza quelle fatte offline
  await flushPending();
  if (outbox.size) throw new ApiError(0, 'Ci sono spunte non ancora sincronizzate: chiudi la spesa quando torna la rete');
  const r = await api('/list/finish', { method: 'POST' });
  await Promise.all([refreshList(), refreshSuggestions()]);
  return r.count;
}

// ---------- sincronizzazione ----------
// Mentre l'app è aperta chiede al server ogni POLL_MS i contatori di modifica della casa e
// ricarica solo ciò che è cambiato: in ogni schermata, perché le modifiche degli altri
// arrivino subito. Ogni richiesta tiene sveglio il database, quindi se nessuno tocca l'app per
// IDLE_MS, o è in background, si ferma; il primo tocco la fa ripartire subito.
const POLL_MS = 3000;
const IDLE_MS = 10 * 60_000;

/** @type {import('./types').PollResult | null} */
let revs = null;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let pollTimer;
let polling = false, again = false, running = false;
let lastTouch = Date.now(), paused = false;

// Chi usa l'app (o la riapre) la fa ripartire, se si era fermata per inattività
function touch() {
  lastTouch = Date.now();
  if (!paused) return;
  paused = false;
  poll();
}

async function poll() {
  clearTimeout(pollTimer);
  if (!running || document.visibilityState !== 'visible') return;
  if (Date.now() - lastTouch > IDLE_MS) { paused = true; return; }
  if (polling) { again = true; return; } // una richiesta è già in corso: ripeti appena finisce
  polling = true;
  try {
    /** @type {import('./types').PollResult} */
    const r = await api('/poll');
    app.live = true;
    if (r.householdId !== app.me?.activeHouseholdId) {
      // la casa attiva è cambiata da un altro dispositivo
      revs = null;
      await loadMe();
      await loadHousehold();
    } else {
      if (revs) {
        const busy = outbox.size > 0; // non sovrascrivere modifiche locali non ancora inviate
        if (r.list !== revs.list && !busy) { refreshList(); refreshSuggestions(); }
        if (r.catalog !== revs.catalog) refreshCatalog();
        if (r.history !== revs.history) { if (app.history.length) refreshHistory(); refreshSuggestions(); }
        if (r.household !== revs.household) loadMe();
        if (busy) { flushOutbox(); r.list = revs.list; } // la lista si ricarica a coda svuotata
      }
      revs = r;
    }
  } catch (err) {
    const e = /** @type {ApiError} */ (err);
    app.live = false;
    if (e.status === 401) { stopSync(); app.me = null; }
    else if (e.status === 403 || e.status === 400) {
      // rimossi dalla casa o casa eliminata: passa a un'altra
      revs = null;
      toast('Non fai più parte di quella casa');
      await loadMe();
      if (app.me?.activeHouseholdId) await loadHousehold();
      else stopSync();
    }
  } finally {
    polling = false;
  }
  if (!running) return;
  if (again) { again = false; return poll(); }
  pollTimer = setTimeout(poll, POLL_MS);
}

export function startSync() {
  running = !!app.me;
  revs = null;
  paused = false;
  lastTouch = Date.now();
  poll();
}
export function stopSync() {
  running = false;
  clearTimeout(pollTimer);
  app.live = false;
}

window.addEventListener('online', () => { app.online = true; flushOutbox(); poll(); });
window.addEventListener('offline', () => { app.online = false; app.live = false; });
document.addEventListener('visibilitychange', () => {
  if (!app.me) return;
  if (document.visibilityState === 'visible') {
    lastTouch = Date.now();
    paused = false;
    flushOutbox(); poll();
  } else flushPending(); // l'app va in background: invia le quantità ancora in attesa
});
window.addEventListener('pointerdown', touch, { capture: true, passive: true });
window.addEventListener('keydown', touch, { capture: true });
