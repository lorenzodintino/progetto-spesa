// S3: header di sicurezza. La pagina carica solo risorse del sito stesso, non può essere mostrata
// dentro un altro sito e non passa ad altri siti l'indirizzo (il link d'invito contiene il token).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, test } from 'vitest';
import request from 'supertest';
import { startTestApp } from './helpers.js';

let t, SECURITY_HEADERS;
beforeAll(async () => {
  t = await startTestApp();
  ({ SECURITY_HEADERS } = await import('../server/headers.js'));
});
afterAll(() => t.stop());

const csp = () => SECURITY_HEADERS['Content-Security-Policy'];
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('ogni risposta del server proprio ha gli header di sicurezza', async () => {
  const res = await request(t.app).get('/api/me').expect(401);

  expect(res.headers['content-security-policy']).toBe(csp());
  expect(res.headers['referrer-policy']).toBe('no-referrer');
  expect(res.headers['x-content-type-options']).toBe('nosniff');
});

test('la pagina non può essere mostrata dentro un altro sito', () => {
  expect(csp()).toContain("frame-ancestors 'none'");
});

test('la CSP non permette script inline qualsiasi né eval', () => {
  expect(csp()).toContain("default-src 'self'");
  expect(csp()).not.toContain('unsafe-inline');
  expect(csp()).not.toContain('unsafe-eval');
});

test('la CSP permette gli script inline di index.html con la loro impronta', () => {
  // Il browser calcola l'impronta sul testo dello script dopo il parsing HTML, che trasforma i fine
  // riga CRLF in LF: su Windows git può scrivere index.html con CRLF, e il test deve fare lo stesso
  const html = read('../web/index.html').replace(/\r\n?/g, '\n');
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  expect(inline.length).toBeGreaterThan(0);

  for (const code of inline) {
    const hash = createHash('sha256').update(code).digest('base64');
    expect(csp(), 'script inline di index.html cambiato: aggiorna la sua impronta in server/headers.js e vercel.json')
      .toContain(`'sha256-${hash}'`);
  }
});

test('su Vercel vercel.json manda gli stessi header', () => {
  const rules = JSON.parse(read('../vercel.json')).headers;
  const all = rules.find((r) => r.source === '/(.*)');

  expect(Object.fromEntries(all.headers.map((h) => [h.key, h.value]))).toEqual(SECURITY_HEADERS);
});
