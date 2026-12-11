// Service worker: app utilizzabile offline. Quando esce una versione nuova si propone «Aggiorna»
// invece di ricaricare da soli (potrebbe interrompere qualcosa a metà).

/**
 * Registra /sw.js. offri(worker) mostra «Aggiorna» (che manda 'skipWaiting' al worker);
 * ricarica() viene chiamata quando la versione nuova ha preso il controllo della pagina.
 * @param {{ sw: ServiceWorkerContainer, offri: (worker: ServiceWorker) => void, ricarica: () => void }} opzioni
 */
export function avviaServiceWorker({ sw, offri, ricarica }) {
  // Al primo accesso il service worker prende il controllo della pagina (clients.claim) senza che
  // cambi versione: lì non si ricarica, altrimenti si perde quello che si sta scrivendo
  let controllata = !!sw.controller;
  let reloading = false;
  sw.addEventListener('controllerchange', () => {
    if (!controllata) { controllata = true; return; }
    if (reloading) return;
    reloading = true;
    ricarica();
  });

  return sw.register('/sw.js').then((reg) => {
    if (reg.waiting && sw.controller) offri(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && sw.controller) offri(worker);
      });
    });
    // controlla aggiornamenti quando l'app torna in primo piano
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => { /* senza service worker l'app funziona lo stesso, ma non offline */ });
}
