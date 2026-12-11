// Service worker generato durante la build (vedi vite.config.js): versione ed elenco dei file
// vengono inseriti lì. Ogni pubblicazione ha una versione nuova, quindi una cache nuova.
const VERSION = '__VERSION__';
const CACHE = `spesa-${VERSION}`;
const PRECACHE = __PRECACHE__;
const NAV_TIMEOUT_MS = 3500; // con poco segnale non aspettare la rete all'infinito

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })))));
  // niente skipWaiting automatico: la nuova versione si attiva quando l'utente preme "Aggiorna"
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('spesa-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  // Pagine: rete (con timeout), altrimenti la pagina in cache
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await Promise.race([fetch(req), timeout(NAV_TIMEOUT_MS)]);
        if (res.ok) cache.put('/', res.clone());
        return res;
      } catch {
        return (await cache.match('/')) || Response.error();
      }
    })());
    return;
  }

  // File con l'hash nel nome: non cambiano mai, prima la cache
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }

  // Icone, manifest e altri file: subito dalla cache, aggiornati in background
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(req);
    const update = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
    if (hit) { e.waitUntil(update.catch(() => {})); return hit; }
    return update;
  }));
});
