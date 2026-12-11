// D2: migrazioni a versioni. Il database di produzione è ancora quello della versione originale,
// ma ne esistono altri due tipi (aggiornati dalla versione dell'amico o dal nostro schema.sql del
// 9 dicembre): tutti devono arrivare allo stesso schema senza perdere dati né sessioni.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { afterEach, expect, test } from 'vitest';
import request from 'supertest';
import { startTestApp } from './helpers.js';

const sql = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const BASE = () => sql('../server/migrations/001_base.sql');
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

let t;
afterEach(async () => { await t?.stop(); t = null; });

// Dati di una casa come li ha salvati la versione originale (token di sessione in chiaro)
const DATI_ONLINE = `
  INSERT INTO users (name, email, password_hash) VALUES ('Anna', 'anna@example.com', 'x:y');
  INSERT INTO households (name, created_by) SELECT 'Casa di Anna', id FROM users;
  INSERT INTO memberships (user_id, household_id) SELECT u.id, h.id FROM users u, households h;
  UPDATE users SET active_household_id = (SELECT id FROM households);
  INSERT INTO sessions (token, user_id, expires_at) SELECT 'tok-online', id, now() + interval '50 days' FROM users;
  INSERT INTO categories (name, icon, aisle_order) VALUES ('Reparto di prova', '🧺', 10);
  INSERT INTO products (name, icon, category_id, household_id)
    SELECT v.n, '🧺', c.id, h.id FROM (VALUES ('Pane di Matera'), ('Olio del nonno')) v(n), categories c, households h;
  INSERT INTO list_items (household_id, product_id, quantity, added_by)
    SELECT p.household_id, p.id, '2', h.created_by FROM products p JOIN households h ON h.id = p.household_id;
`;

const loginSbagliato = (app) => request(app).post('/api/auth/login')
  .set('x-requested-with', 'spesa').send({ email: 'nessuno@example.com', password: 'sbagliata' });

async function colonne(tabella) {
  const { rows } = await t.q(
    `SELECT column_name FROM information_schema.columns WHERE table_name = $1 ORDER BY column_name`, [tabella]);
  return rows.map((r) => r.column_name);
}

test('le migrazioni si possono rieseguire senza errori né duplicati', async () => {
  t = await startTestApp();
  const { migrate } = await import('../server/migrations.js');

  await migrate();

  const { rows: [p] } = await t.q(`SELECT count(*)::int AS n FROM products WHERE household_id IS NULL`);
  const { rows: [m] } = await t.q(`SELECT count(*)::int AS n FROM schema_migrations`);
  expect(p.n).toBeGreaterThan(400);
  expect(m.n).toBe(3);
});

test('il database della versione online si aggiorna senza perdere dati né sessioni', async () => {
  t = await startTestApp({ prima: BASE() + DATI_ONLINE });

  const me = await request(t.app).get('/api/me').set('Cookie', 'sid=tok-online');
  const list = await request(t.app).get('/api/list').set('Cookie', 'sid=tok-online');

  expect(me.status).toBe(200);
  expect(me.body.user.name).toBe('Anna');
  expect(list.body.map((i) => i.name).sort()).toEqual(['Olio del nonno', 'Pane di Matera']);
  const { rows } = await t.q(`SELECT token_hash FROM sessions`);
  expect(rows.map((r) => r.token_hash)).toEqual([sha256('tok-online')]);
});

test('un database aggiornato dalla versione dell\'amico riceve la tabella dei tentativi giusta', async () => {
  t = await startTestApp({
    prima: BASE() + sql('./fixtures/002_amico.sql') + `
      CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());
      INSERT INTO schema_migrations (version) VALUES ('001_base'), ('002_sicurezza_e_sync');`,
  });

  expect(await colonne('auth_attempts')).toEqual(['at', 'email', 'id', 'kind', 'net']);
  expect((await loginSbagliato(t.app)).status).toBe(401);
});

test('un database creato dalla versione precedente (schema.sql) si aggiorna', async () => {
  t = await startTestApp({
    prima: BASE() + `
      CREATE TABLE auth_attempts (
        id BIGSERIAL PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('login', 'register')),
        net TEXT NOT NULL, email TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now());
      CREATE INDEX auth_attempts_net ON auth_attempts (kind, net, at);
      CREATE INDEX auth_attempts_at ON auth_attempts (at);`,
  });

  expect(await colonne('auth_attempts')).toEqual(['at', 'email', 'id', 'kind', 'net']);
  expect((await loginSbagliato(t.app)).status).toBe(401);
});

// Il lock delle migrazioni (pg_advisory_lock) è legato alla connessione: il pooler di Neon
// (PgBouncer in modalità transazione) può mandare lock e sblocco a connessioni diverse e lasciarlo
// preso, bloccando le build successive. Neon su Vercel fornisce anche la connessione diretta.
test.each(['DATABASE_URL_UNPOOLED', 'POSTGRES_URL_NON_POOLING'])(
  'con %s le migrazioni usano la connessione diretta e non il pooler', async (variabile) => {
    t = await startTestApp();
    const { migrate } = await import('../server/migrations.js');
    process.env[variabile] = 'postgres://spesa:spesa@127.0.0.1:1/diretta'; // irraggiungibile apposta
    try {
      await expect(migrate()).rejects.toThrow(/ECONNREFUSED|connect/);
    } finally {
      delete process.env[variabile];
    }
  });
