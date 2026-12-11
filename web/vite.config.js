import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Genera dist/sw.js: versione = hash dei file pubblicati, elenco dei file da tenere offline.
function serviceWorker() {
  return {
    name: 'spesa-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const publicDir = new URL('./public/', import.meta.url);
      const publicFiles = readdirSync(publicDir);
      const hash = createHash('sha256');
      for (const f of Object.keys(bundle).sort()) hash.update(f);
      for (const f of publicFiles.sort()) hash.update(f).update(readFileSync(new URL(f, publicDir)));
      const version = hash.digest('hex').slice(0, 12);
      const precache = ['/', ...publicFiles.map((f) => `/${f}`), ...Object.keys(bundle).map((f) => `/${f}`)]
        .filter((f) => f !== '/index.html');
      const source = readFileSync(new URL('./sw/sw.template.js', import.meta.url), 'utf8')
        .replace('__VERSION__', version)
        .replace('__PRECACHE__', JSON.stringify(precache));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [svelte(), serviceWorker()],
  // nei test i componenti girano nel browser simulato (jsdom), non lato server
  resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  // i test stanno in test/ (setup.js completa jsdom per le transizioni di Svelte)
  test: { environment: 'jsdom', include: ['test/**/*.test.js'], setupFiles: ['test/setup.js'] },
  build: { target: 'es2020' },
});
