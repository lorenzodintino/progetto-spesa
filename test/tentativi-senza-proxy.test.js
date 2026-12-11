// S1 su un server proprio senza proxy davanti (TRUST_PROXY non impostato): l'header
// X-Forwarded-For lo scrive chi fa la richiesta, quindi non deve cambiare l'IP contato.
import { afterAll, beforeAll, beforeEach, test } from 'vitest';
import request from 'supertest';
import { CSRF, registerUser, startTestApp } from './helpers.js';

let t;
beforeAll(async () => { t = await startTestApp(); });
afterAll(() => t.stop());
beforeEach(() => t.reset());

test('un X-Forwarded-For inventato non aggira il blocco', async () => {
  await registerUser(t.app, 'Anna');
  const attempt = (i, password) => request(t.app).post('/api/auth/login').set(CSRF)
    .set('X-Forwarded-For', `198.51.100.${i}`)
    .send({ email: 'anna@example.com', password });

  for (let i = 1; i <= 10; i++) await attempt(i, 'sbagliata').expect(401);

  await attempt(11, 'password123').expect(429);
});
