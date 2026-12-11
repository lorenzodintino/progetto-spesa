// S1: limiti ai tentativi di accesso e di registrazione, perché nessuno possa provare password
// a raffica (ogni tentativo costa anche CPU: scrypt). Qui l'app sta dietro un proxy che passa
// l'IP del client in X-Forwarded-For, come su Vercel: così i test simulano reti diverse.
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import request from 'supertest';
import { CSRF, registerUser, startTestApp } from './helpers.js';

let t;
beforeAll(async () => {
  process.env.TRUST_PROXY = '1';
  t = await startTestApp();
});
afterAll(async () => {
  delete process.env.TRUST_PROXY;
  await t.stop();
});
beforeEach(() => t.reset());

const ANNA = { email: 'anna@example.com', password: 'password123' };
const login = (ip, body) => request(t.app).post('/api/auth/login').set(CSRF).set('X-Forwarded-For', ip).send(body);
const wrong = (ip, email = ANNA.email) => login(ip, { email, password: 'sbagliata' });
async function fail(n, ip, email) {
  for (let i = 0; i < n; i++) await wrong(ip, email).expect(401);
}
const register = (ip, name) => request(t.app).post('/api/auth/register').set(CSRF).set('X-Forwarded-For', ip)
  .send({ name, email: `${name.toLowerCase()}@example.com`, password: 'password123' });

test('dopo 10 password sbagliate quell\'email da quella rete è bloccata, anche con la password giusta', async () => {
  await registerUser(t.app, 'Anna');
  await fail(10, '203.0.113.5');

  const res = await login('203.0.113.5', ANNA).expect(429);

  expect(res.body.error).toMatch(/Troppi tentativi/);
});

test('passati 15 minuti si può riprovare', async () => {
  await registerUser(t.app, 'Anna');
  await fail(10, '203.0.113.5');

  await t.q(`UPDATE auth_attempts SET at = at - interval '15 minutes'`);

  await login('203.0.113.5', ANNA).expect(200);
});

test('il blocco vale solo per quella rete: da un\'altra si accede', async () => {
  await registerUser(t.app, 'Anna');
  await fail(10, '203.0.113.5');

  await login('198.51.100.7', ANNA).expect(200);
});

test('un accesso riuscito azzera le password sbagliate', async () => {
  await registerUser(t.app, 'Anna');
  await fail(9, '203.0.113.5');
  await login('203.0.113.5', ANNA).expect(200);

  await fail(10, '203.0.113.5');
  await wrong('203.0.113.5').expect(429);
});

test('da una rete al massimo 50 tentativi sbagliati in 15 minuti, su qualunque email', async () => {
  await registerUser(t.app, 'Anna');
  for (let i = 0; i < 50; i++) await wrong('203.0.113.5', `nessuno${i}@example.com`).expect(401);

  await wrong('203.0.113.5', 'altro@example.com').expect(429);
  await login('203.0.113.5', ANNA).expect(429);
});

test('gli indirizzi IPv6 della stessa rete /64 contano come uno solo', async () => {
  await registerUser(t.app, 'Anna');
  for (let i = 1; i <= 10; i++) await wrong(`2001:db8:1:2::${i}`).expect(401);

  await login('2001:db8:1:2:ffff::1', ANNA).expect(429);
  await login('2001:db8:1:3::1', ANNA).expect(200);
});

test('da una rete al massimo 10 registrazioni in un\'ora', async () => {
  for (let i = 0; i < 10; i++) await register('203.0.113.5', `Utente${i}`).expect(200);

  const res = await register('203.0.113.5', 'Undicesimo').expect(429);
  expect(res.body.error).toMatch(/Troppe registrazioni/);
  await register('198.51.100.7', 'Altrove').expect(200);
});

// Con una raffica ne possono passare anche meno di 10: conta che non si superi il limite.
test('tentativi mandati tutti insieme non superano il limite', async () => {
  await registerUser(t.app, 'Anna');

  const res = await Promise.all(Array.from({ length: 30 }, () => wrong('203.0.113.5')));
  const codes = res.map((r) => r.status);

  expect(codes.every((c) => c === 401 || c === 429)).toBe(true);
  expect(codes.filter((c) => c === 401).length).toBeLessThanOrEqual(10);
});

test('registrazioni mandate tutte insieme non superano il limite', async () => {
  const res = await Promise.all(Array.from({ length: 15 }, (_, i) => register('203.0.113.5', `Utente${i}`)));
  const codes = res.map((r) => r.status);

  expect(codes.every((c) => c === 200 || c === 429)).toBe(true);
  expect(codes.filter((c) => c === 200).length).toBeLessThanOrEqual(10);
});

test('chi riprova mentre è bloccato non allunga il blocco', async () => {
  await registerUser(t.app, 'Anna');
  await fail(10, '203.0.113.5');
  await t.q(`UPDATE auth_attempts SET at = at - interval '10 minutes'`);

  for (let i = 0; i < 10; i++) await login('203.0.113.5', ANNA).expect(429);
  await t.q(`UPDATE auth_attempts SET at = at - interval '5 minutes'`);

  await login('203.0.113.5', ANNA).expect(200);
});
