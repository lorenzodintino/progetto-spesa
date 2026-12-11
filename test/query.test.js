// P1: verificare sessione e appartenenza alla casa costa una sola query, e il polling
// (che ogni telefono fa di continuo) non ne fa altre. Meno query = meno lavoro per Neon.
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { CSRF, registerUser, startTestApp } from './helpers.js';

let t, pool;
beforeAll(async () => {
  t = await startTestApp();
  ({ pool } = await import('../server/db.js'));
});
afterAll(() => t.stop());
beforeEach(() => t.reset());

// Conta le query mandate al database mentre gira fn
async function queriesDuring(fn) {
  const spy = vi.spyOn(pool, 'query');
  try {
    await fn();
    return spy.mock.calls.length;
  } finally {
    spy.mockRestore();
  }
}

test('il polling fa una sola query al database', async () => {
  const anna = await registerUser(t.app, 'Anna');

  const n = await queriesDuring(() => anna.get('/api/poll').expect(200));

  expect(n).toBe(1);
});

test('il polling risponde con i contatori della casa indicata nell\'header', async () => {
  const anna = await registerUser(t.app, 'Anna');
  const { body: first } = await anna.get('/api/me').expect(200);
  const { body: second } = await anna.post('/api/households').set(CSRF).send({ name: 'Casa al mare' }).expect(200);
  await anna.post('/api/list').set(CSRF).set('X-Household-Id', String(first.activeHouseholdId))
    .send({ product_id: (await t.q(`SELECT id FROM products WHERE household_id IS NULL LIMIT 1`)).rows[0].id }).expect(200);

  const { body: poll } = await anna.get('/api/poll').set('X-Household-Id', String(first.activeHouseholdId)).expect(200);

  expect(poll.householdId).toBe(first.activeHouseholdId);
  expect(poll.householdId).not.toBe(second.id);
  expect(poll.list).toBeGreaterThan(0);
});

test('il polling di una casa di cui non si è membri risponde 403', async () => {
  const anna = await registerUser(t.app, 'Anna');
  const bruno = await registerUser(t.app, 'Bruno');
  const { body: annaMe } = await anna.get('/api/me').expect(200);

  await bruno.get('/api/poll').set('X-Household-Id', String(annaMe.activeHouseholdId)).expect(403);
});
