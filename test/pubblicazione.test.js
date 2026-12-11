// Pubblicazione su Vercel: la migrazione cambia il database su cui gira ancora la versione
// precedente, quindi va fatta per ultima. Se la build dell'app fallisce, il database resta com'era
// e la versione online continua a funzionare.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

test('su Vercel prima si compila l\'app, poi si migra il database', () => {
  expect(vercel.buildCommand).toBe('npm run vercel-build');
  const passi = pkg.scripts['vercel-build'].split('&&').map((p) => p.trim());
  expect(passi).toEqual(['npm run build --prefix web', 'node server/migrate.js']);
});
