// Service worker e versioni nuove (U3): si propone «Aggiorna», e la pagina si ricarica solo quando
// cambia davvero versione. Al primo accesso il service worker prende il controllo della pagina senza
// che cambi nulla: ricaricare lì cancellerebbe quello che si sta scrivendo (es. la registrazione da un invito).
import { expect, test, vi } from 'vitest';
import { avviaServiceWorker } from '../src/lib/aggiornamento.js';

/** Finto navigator.serviceWorker con una registrazione */
function finto({ controllata, inAttesa = null }) {
  const reg = Object.assign(new EventTarget(), { waiting: inAttesa, installing: null, update: vi.fn(async () => {}) });
  const sw = Object.assign(new EventTarget(), {
    controller: controllata ? {} : null,
    register: vi.fn(async () => reg),
  });
  return { sw, reg };
}

const avvia = (sw) => {
  const offri = vi.fn();
  const ricarica = vi.fn();
  const pronto = avviaServiceWorker({ sw: /** @type {any} */ (sw), offri, ricarica });
  return { offri, ricarica, pronto };
};

test('al primo accesso il service worker prende il controllo senza ricaricare la pagina', async () => {
  const { sw } = finto({ controllata: false });
  const { ricarica, pronto } = avvia(sw);
  await pronto;

  sw.controller = {};
  sw.dispatchEvent(new Event('controllerchange')); // clients.claim() del primo service worker

  expect(ricarica).not.toHaveBeenCalled();
});

test('dopo «Aggiorna» la pagina si ricarica, una volta sola', async () => {
  const { sw } = finto({ controllata: true });
  const { ricarica, pronto } = avvia(sw);
  await pronto;

  sw.dispatchEvent(new Event('controllerchange'));
  sw.dispatchEvent(new Event('controllerchange'));

  expect(ricarica).toHaveBeenCalledTimes(1);
});

test('con una versione nuova già in attesa propone subito «Aggiorna»', async () => {
  const attesa = { postMessage: vi.fn() };
  const { sw } = finto({ controllata: true, inAttesa: attesa });
  const { offri, pronto } = avvia(sw);
  await pronto;

  expect(sw.register).toHaveBeenCalledWith('/sw.js');
  expect(offri).toHaveBeenCalledWith(attesa);
});

test('al primo accesso non propone «Aggiorna»: non c\'è una versione vecchia da sostituire', async () => {
  const { sw, reg } = finto({ controllata: false });
  const { offri, pronto } = avvia(sw);
  await pronto;

  const nuovo = Object.assign(new EventTarget(), { state: 'installing' });
  reg.installing = nuovo;
  reg.dispatchEvent(new Event('updatefound'));
  nuovo.state = 'installed';
  nuovo.dispatchEvent(new Event('statechange'));

  expect(offri).not.toHaveBeenCalled();
});
