import { mount } from 'svelte';
import '@fontsource-variable/onest';
import './app.css';
import App from './App.svelte';
import { initTheme } from './lib/tema.svelte.js';
import { toast } from './lib/store.svelte.js';
import { avviaServiceWorker } from './lib/aggiornamento.js';

initTheme();

mount(App, { target: /** @type {HTMLElement} */ (document.getElementById('app')) });

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  avviaServiceWorker({
    sw: navigator.serviceWorker,
    offri: (worker) => toast('È disponibile una nuova versione', {
      ms: 0,
      action: { label: 'Aggiorna', fn: () => worker.postMessage('skipWaiting') },
    }),
    ricarica: () => location.reload(),
  });
}
