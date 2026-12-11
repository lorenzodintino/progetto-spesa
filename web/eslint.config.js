import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  js.configs.recommended,
  ...svelte.configs.recommended,
  {
    languageOptions: { globals: globals.browser },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // Map e Date qui sono solo valori temporanei dentro $derived o dati volutamente non reattivi (timer):
      // la regola li segnala comunque
      'svelte/prefer-svelte-reactivity': 'off',
    },
  },
  {
    // il service worker gira in un contesto diverso dalla pagina
    files: ['sw/**'],
    // __PRECACHE__ lo sostituisce la build (vite.config.js) con l'elenco dei file
    languageOptions: { globals: { ...globals.serviceworker, __PRECACHE__: 'readonly' } },
  },
  {
    files: ['vite.config.js', 'eslint.config.js', 'test/**'],
    languageOptions: { globals: globals.node },
  },
];
