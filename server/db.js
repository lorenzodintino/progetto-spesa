import pg from 'pg';

// Su Vercel + Neon usa la stringa di connessione "pooled" (host con -pooler).
// Ogni istanza serverless tiene poche connessioni.
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || process.env.POSTGRES_URL || 'postgres://spesa:spesa@localhost:5432/spesa',
  max: process.env.VERCEL ? 3 : 10,
  idleTimeoutMillis: 10000,
});

export const q = (text, params) => pool.query(text, params);

// Esegue fn(client) in una transazione
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await fn(client);
    await client.query('COMMIT');
    return res;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
