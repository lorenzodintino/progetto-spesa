import { defineConfig } from 'vitest/config';

// Test del backend (cartella test/). I test del frontend stanno in web/.
export default defineConfig({
  test: {
    include: ['test/**/*.test.js'],
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
