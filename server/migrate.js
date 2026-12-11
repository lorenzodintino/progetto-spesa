// Applica le migrazioni. Su Vercel gira durante la build, ma solo per la produzione:
// i deploy di anteprima (Preview) non devono modificare il database di produzione.
import { migrate } from './migrations.js';
import { pool } from './db.js';

const env = process.env.VERCEL_ENV;
if (env && env !== 'production') {
  console.log(`Build "${env}": migrazioni saltate (si applicano solo in produzione).`);
  process.exit(0);
}
if (process.env.VERCEL && !process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
  console.error('Manca DATABASE_URL: collega il database Neon al progetto Vercel (Storage).');
  process.exit(1);
}
await migrate({ log: (m) => console.log(m) });
await pool.end();
console.log('Database aggiornato');
