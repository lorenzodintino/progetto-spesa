// Avvia l'app Express collegata a un Postgres in memoria (PGlite), senza installare nulla.
import { createServer } from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import request from 'supertest';
import { vi } from 'vitest';

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

// App e database dell'ultimo startTestApp(): li usano client(), registered() e gli altri qui sotto
let current;

// prima: SQL eseguito sul database vuoto prima delle migrazioni, per simulare un database
// creato da una versione precedente dell'app.
export async function startTestApp({ prima } = {}) {
  const pglite = await PGlite.create();
  const port = await freePort();
  const socket = new PGLiteSocketServer({ db: pglite, port, maxConnections: 20 });
  await socket.start();

  // db.js legge DATABASE_URL quando viene importato: impostala prima. Moduli nuovi a ogni avvio,
  // così un file di test può usare più database.
  process.env.DATABASE_URL = `postgres://postgres@127.0.0.1:${port}/postgres`;
  vi.resetModules();
  const { pool, q } = await import('../server/db.js');
  const { migrate } = await import('../server/migrations.js');
  const { default: app } = await import('../server/app.js');
  if (prima) await q(prima);
  await migrate();
  current = { app, q };

  return {
    app,
    q,
    // Svuota i dati degli utenti; il catalogo globale resta
    async reset() {
      await q('DELETE FROM users');
      await q('DELETE FROM households');
      await q('DELETE FROM auth_attempts');
    },
    async stop() {
      await pool.end();
      await socket.stop();
      await pglite.close();
    },
  };
}

// Header che il vero client manda con ogni richiesta (protezione CSRF)
export const CSRF = { 'x-requested-with': 'spesa' };

// Registra un utente e ritorna un agent con il cookie di sessione
export async function registerUser(app, name, extra = {}) {
  const agent = request.agent(app);
  const email = `${name.toLowerCase()}@example.com`;
  await agent.post('/api/auth/register').set(CSRF).send({ name, email, password: 'password123', ...extra }).expect(200);
  return agent;
}

// ---------- strumenti dei test dell'API (dalla versione dell'amico) ----------
let n = 0;
export const uniqueEmail = (p = 'u') => `${p}${Date.now().toString(36)}${n++}@test.it`;

// Un "telefono": mantiene i cookie e manda l'header anti-CSRF come il vero client.
// hid (facoltativo) va nell'header X-Household-Id, come per le modifiche della coda offline.
export function client() {
  const agent = request.agent(current.app);
  const h = (r, hid) => {
    r = r.set(CSRF);
    return hid ? r.set('x-household-id', String(hid)) : r;
  };
  return {
    agent,
    get: (url, hid) => h(agent.get(url), hid),
    post: (url, body, hid) => h(agent.post(url), hid).send(body ?? {}),
    patch: (url, body, hid) => h(agent.patch(url), hid).send(body ?? {}),
    del: (url, hid) => h(agent.delete(url), hid),
  };
}

// Registra un utente con un'email nuova e ritorna { c, me, email, hid }
export async function registered(name = 'Utente', extra = {}) {
  const c = client();
  const email = uniqueEmail(name.toLowerCase().replace(/[^a-z]/g, '').slice(0, 10));
  const r = await c.post('/api/auth/register', { name, email, password: 'password1', ...extra });
  if (r.status !== 200) throw new Error(`registrazione: ${r.status} ${JSON.stringify(r.body)}`);
  const me = (await c.get('/api/me')).body;
  return { c, me, email, hid: me.activeHouseholdId };
}

export async function productId(name) {
  const { rows } = await current.q(`SELECT id FROM products WHERE name=$1 AND household_id IS NULL`, [name]);
  return rows[0].id;
}

export async function revs(hid) {
  const { rows } = await current.q(
    `SELECT rev_list, rev_catalog, rev_history, rev_household FROM households WHERE id=$1`, [hid]);
  return rows[0];
}

export const resetAttempts = () => current.q('DELETE FROM auth_attempts');
