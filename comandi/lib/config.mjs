// Configurazione dei comandi locali, letta dal file .env nella radice del progetto.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const PREDEFINITI = { DOCKER_CONTAINER: 'spesa-postgres', DOCKER_PORTA: '5433', PORTA: '3000' };

// Righe CHIAVE=valore; ignora righe vuote e commenti (#); toglie spazi e virgolette attorno al valore.
export function parseEnv(text) {
  const out = {};
  for (const riga of text.split(/\r?\n/)) {
    const r = riga.trim();
    if (!r || r.startsWith('#') || !r.includes('=')) continue;
    const i = r.indexOf('=');
    out[r.slice(0, i).trim()] = r.slice(i + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

function porta(chiave, valore) {
  const n = Number(valore);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`${chiave} non valida: ${valore}`);
  return n;
}

export const DB = 'spesa'; // utente, password e nome del database locale

/** Indirizzo del database dell'app nel container, raggiungibile solo da questo PC */
export const urlDatabase = (porta) => `postgres://${DB}:${DB}@localhost:${porta}/${DB}`;
export const IMMAGINE = 'postgres:17'; // la versione usata su Neon

// Argomenti di `docker run` per creare il container del database. La porta è legata a 127.0.0.1:
// il database (password "spesa") non deve essere raggiungibile da altri PC della stessa rete.
export function argomentiCreaContainer({ container, portaDb }) {
  return ['run', '-d', '--name', container,
    '-e', `POSTGRES_USER=${DB}`, '-e', `POSTGRES_PASSWORD=${DB}`, '-e', `POSTGRES_DB=${DB}`,
    '-p', `127.0.0.1:${portaDb}:5432`, '-v', `${container}-dati:/var/lib/postgresql/data`, IMMAGINE];
}

export function leggiConfig(root) {
  const file = join(root, '.env');
  const env = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  const predefiniti = Object.keys(PREDEFINITI).filter((k) => !env[k]);
  const v = (k) => env[k] || PREDEFINITI[k];
  return {
    container: v('DOCKER_CONTAINER'),
    portaDb: porta('DOCKER_PORTA', v('DOCKER_PORTA')),
    portaApp: porta('PORTA', v('PORTA')),
    predefiniti,
  };
}
