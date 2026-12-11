// Migrazioni a versioni: i file migrations/NNN_nome.sql vengono applicati una volta sola,
// in ordine, ciascuno nella sua transazione. Il catalogo globale viene ricaricato solo
// quando il contenuto di catalog.js cambia.
import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { pool } from './db.js';
import { categories, renamedCategories } from './catalog.js';

const DIR = new URL('./migrations/', import.meta.url);
const LOCK_ID = 727274; // evita che due processi migrino insieme
const SEED_VERSION = 2; // da incrementare se cambia la logica di seedCatalog

// Il lock è legato alla connessione: il pooler di Neon (PgBouncer in modalità transazione) può
// mandare lock e sblocco a connessioni diverse e lasciarlo preso. Se c'è la connessione diretta
// (Neon su Vercel la fornisce con queste variabili) le migrazioni usano quella.
function directPool() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING;
  return url ? new pg.Pool({ connectionString: url, max: 1 }) : null;
}

export async function migrate({ log = () => {} } = {}) {
  const direct = directPool();
  try {
    await migrateWith(await (direct ?? pool).connect(), log);
  } finally {
    await direct?.end();
  }
}

/** @param {import('pg').PoolClient} client */
async function migrateWith(client, log) {
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const { rows } = await client.query('SELECT version FROM schema_migrations');
    const done = new Set(rows.map((r) => r.version));
    const files = (await readdir(DIR)).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
    for (const f of files) {
      const version = f.replace(/\.sql$/, '');
      if (done.has(version)) continue;
      const sql = await readFile(new URL(f, DIR), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
        await client.query('COMMIT');
        log(`migrazione applicata: ${version}`);
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`Migrazione ${version} fallita: ${e.message}`, { cause: e });
      }
    }
    await seedCatalog(client, log);
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]).catch(() => {});
    client.release();
  }
}

async function seedCatalog(db, log) {
  const hash = createHash('sha256')
    .update(JSON.stringify({ SEED_VERSION, categories, renamedCategories }))
    .digest('hex');
  const { rows } = await db.query(`SELECT value FROM app_meta WHERE key='catalog_hash'`);
  if (rows[0]?.value === hash) return;

  await db.query('BEGIN');
  try {
    // Reparti rinominati: il vecchio reparto prende il nuovo nome e tiene i suoi prodotti
    for (const [from, to] of Object.entries(renamedCategories)) {
      await db.query(
        `UPDATE categories SET name=$2 WHERE name=$1 AND NOT EXISTS (SELECT 1 FROM categories WHERE name=$2)`, [from, to]);
    }

    const names = [], icons = [], orders = [];
    const pNames = [], pIcons = [], pCats = [];
    categories.forEach((c, i) => {
      names.push(c.name); icons.push(c.icon); orders.push((i + 1) * 10);
      for (const [name, icon] of c.products) { pNames.push(name); pIcons.push(icon); pCats.push(c.name); }
    });
    await db.query(
      `INSERT INTO categories (name, icon, aisle_order)
       SELECT * FROM unnest($1::text[], $2::text[], $3::int[])
       ON CONFLICT (name) DO UPDATE SET icon = EXCLUDED.icon, aisle_order = EXCLUDED.aisle_order`,
      [names, icons, orders]);
    // reparti non più in elenco: via se vuoti, altrimenti in fondo (prima di "Altro")
    await db.query(
      `DELETE FROM categories c WHERE NOT (c.name = ANY($1::text[]))
         AND NOT EXISTS (SELECT 1 FROM products p WHERE p.category_id = c.id)`, [names]);
    await db.query(`UPDATE categories SET aisle_order = 9000 + id WHERE NOT (name = ANY($1::text[]))`, [names]);
    await db.query(`UPDATE categories SET aisle_order = 99999 WHERE name = 'Altro'`);

    await db.query(
      `INSERT INTO products (name, icon, category_id, sort_order)
       SELECT n, i, c.id, ord FROM unnest($1::text[], $2::text[], $3::text[]) WITH ORDINALITY AS t(n, i, cat, ord)
       JOIN categories c ON c.name = t.cat
       ON CONFLICT (lower(name)) WHERE household_id IS NULL
       DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, category_id = EXCLUDED.category_id,
                     sort_order = EXCLUDED.sort_order`,
      [pNames, pIcons, pCats]);

    // Prodotti creati da una casa che ora esistono nel catalogo globale: unisci, senza perdere lista e storico
    await db.query(`
      CREATE TEMP TABLE merge ON COMMIT DROP AS
        SELECT c.id AS custom_id, g.id AS global_id
        FROM products c JOIN products g ON lower(g.name) = lower(c.name) AND g.household_id IS NULL
        WHERE c.household_id IS NOT NULL`);
    await db.query(`UPDATE purchase_history ph SET product_id = m.global_id FROM merge m WHERE ph.product_id = m.custom_id`);
    await db.query(`
      DELETE FROM list_items li USING merge m
      WHERE li.product_id = m.custom_id
        AND EXISTS (SELECT 1 FROM list_items x WHERE x.household_id = li.household_id AND x.product_id = m.global_id)`);
    await db.query(`UPDATE list_items li SET product_id = m.global_id FROM merge m WHERE li.product_id = m.custom_id`);
    await db.query(`DELETE FROM products p USING merge m WHERE p.id = m.custom_id`);

    // i telefoni aperti ricaricano catalogo e lista
    await db.query(`UPDATE households SET rev_catalog = rev_catalog + 1, rev_list = rev_list + 1`);
    await db.query(
      `INSERT INTO app_meta (key, value) VALUES ('catalog_hash', $1)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [hash]);
    await db.query('COMMIT');
    log(`catalogo aggiornato: ${pNames.length} prodotti in ${names.length} reparti`);
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  }
}
