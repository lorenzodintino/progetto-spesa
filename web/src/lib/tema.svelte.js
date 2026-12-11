// Tema chiaro o scuro. Senza una scelta segue il telefono; la scelta resta su questo dispositivo.
// index.html imposta già il tema prima che la pagina si disegni, con la stessa regola: tenerli allineati.
const KEY = 'spesa:tema';
const BAR = /** @type {Record<string, string>} */ ({ light: '#ffffff', dark: '#16203d' }); // colore della barra del browser, come in index.html

const query = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
const phoneTheme = () => (query?.matches ? 'dark' : 'light');

export const theme = $state({ value: localStorage.getItem(KEY) || phoneTheme() });

function apply() {
  document.documentElement.dataset.theme = theme.value;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) /** @type {HTMLMetaElement} */ (meta).content = BAR[theme.value];
}

export function initTheme() {
  apply();
  query?.addEventListener('change', () => {
    if (localStorage.getItem(KEY)) return; // chi ha scelto un tema lo tiene
    theme.value = phoneTheme();
    apply();
  });
}

export function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark';
  // scegliere lo stesso tema del telefono vuol dire tornare a seguirlo
  if (theme.value === phoneTheme()) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, theme.value);
  apply();
}
