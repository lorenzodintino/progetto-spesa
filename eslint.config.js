// Lint del backend (server, funzione Vercel, test). Il frontend ha il suo in web/eslint.config.js.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['web/**', 'node_modules/**'] },
  js.configs.recommended,
  {
    languageOptions: { globals: globals.node },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
];
