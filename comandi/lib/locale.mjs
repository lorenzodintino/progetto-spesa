// Database Postgres in Docker e app in background, per provare il progetto in locale.
// Uso: node comandi/lib/locale.mjs <azione>
//   db         controlla Docker, crea o avvia il container del database e aspetta che sia pronto
//   app        avvia l'app in background (fermando quella già accesa) e apre il browser
//   ferma-app  ferma l'app, se è accesa
//   ferma      ferma l'app e il container del database
//   verifica   esegue lint, controlli, test e build (npm run ci); i test usano PGlite, non serve Docker
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { DB, IMMAGINE, ROOT, argomentiCreaContainer, leggiConfig, urlDatabase } from './config.mjs';

const LOCALE = join(ROOT, '.locale');
const PID_FILE = join(LOCALE, 'server.pid');
const LOG_FILE = join(LOCALE, 'server.log');
const ATTESA_S = 60;

// Errore da mostrare all'utente; codice 2 = Docker mancante o spento
class Uscita extends Error {
  constructor(messaggio, codice = 1) { super(messaggio); this.codice = codice; }
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

function docker(args, { mostra = false } = {}) {
  const r = spawnSync('docker', args, { encoding: 'utf8', stdio: mostra ? 'inherit' : 'pipe' });
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim(), assente: r.error?.code === 'ENOENT' };
}

function dockerAttivo() {
  const v = docker(['version', '--format', '{{.Server.Version}}']);
  if (v.assente) return 'assente';
  return v.ok ? 'attivo' : 'spento';
}

function controllaDocker() {
  const stato = dockerAttivo();
  if (stato === 'assente') {
    throw new Uscita('Docker non è installato.\n'
      + 'Scarica Docker Desktop da https://www.docker.com/products/docker-desktop/ , installalo, avvialo e rilancia questo comando.', 2);
  }
  if (stato === 'spento') {
    throw new Uscita('Docker Desktop è installato ma non è avviato.\n'
      + 'Avvialo, aspetta che sia pronto e rilancia questo comando.', 2);
  }
}

// 'true' = acceso, 'false' = fermo, null = non esiste
function statoContainer(nome) {
  const r = docker(['container', 'inspect', '-f', '{{.State.Running}}', nome]);
  return r.ok ? r.out : null;
}

const suggerimentoPorta = (err, porta) => (/port is already allocated|address already in use|bind/i.test(err)
  ? `\nLa porta ${porta} è già usata da un altro programma: cambia DOCKER_PORTA nel file .env.` : '');

async function avviaDb(cfg) {
  controllaDocker();
  const stato = statoContainer(cfg.container);
  if (stato === null) {
    if (!docker(['image', 'inspect', IMMAGINE]).ok) {
      console.log(`Scarico l'immagine ${IMMAGINE} (solo la prima volta, può richiedere qualche minuto)...`);
      if (!docker(['pull', IMMAGINE], { mostra: true }).ok) throw new Uscita(`Non riesco a scaricare ${IMMAGINE}: controlla la connessione.`);
    }
    console.log(`Creo il container ${cfg.container} (database sulla porta ${cfg.portaDb})...`);
    const r = docker(argomentiCreaContainer(cfg));
    if (!r.ok) {
      docker(['rm', '-f', cfg.container]); // non lasciare un container a metà: al prossimo avvio si ricrea
      throw new Uscita(`Non riesco a creare il container: ${r.err}${suggerimentoPorta(r.err, cfg.portaDb)}`);
    }
  } else if (stato === 'false') {
    console.log(`Avvio il container ${cfg.container}...`);
    const r = docker(['start', cfg.container]);
    if (!r.ok) {
      throw new Uscita(`Non riesco ad avviare il container: ${r.err}${suggerimentoPorta(r.err, portaReale(cfg, false) ?? cfg.portaDb)}`
        + `\nSe cambi porta, elimina il container ${cfg.container} da Docker Desktop: verrà ricreato (i dati restano nel volume ${cfg.container}-dati).`);
    }
  } else {
    console.log(`Il container ${cfg.container} è già acceso.`);
  }

  // via TCP: durante la prima inizializzazione Postgres risponde solo sul socket interno
  for (let i = 0; i < ATTESA_S; i++) {
    if (docker(['exec', cfg.container, 'pg_isready', '-h', '127.0.0.1', '-U', DB, '-d', DB]).ok) {
      console.log('Database pronto.');
      return;
    }
    await pausa(1000);
  }
  throw new Uscita(`Il database non risponde dopo ${ATTESA_S} secondi: controlla il container ${cfg.container} in Docker Desktop.`);
}

// Porta del PC a cui il container espone Postgres (può differire da .env se il container esisteva già)
function portaReale(cfg, avvisa = true) {
  const r = docker(['port', cfg.container, '5432/tcp']);
  const porta = Number(r.out.split(/\r?\n/)[0]?.match(/:(\d+)$/)?.[1]);
  if (!porta) return null;
  if (avvisa && porta !== cfg.portaDb) {
    console.log(`Il container ${cfg.container} usa la porta ${porta} (nel file .env c'è ${cfg.portaDb}): uso ${porta}.`);
  }
  return porta;
}

function portaOccupata(porta) {
  return new Promise((resolve) => {
    const s = connect({ host: 'localhost', port: porta });
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('error', () => resolve(false));
  });
}

function ultimeRighe(file, n = 20) {
  if (!existsSync(file)) return '(log vuoto)';
  return readFileSync(file, 'utf8').trimEnd().split(/\r?\n/).slice(-n).join('\n');
}

function eNode(pid) {
  const r = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
  return /^"node\.exe"/im.test(r.stdout || '');
}

function fermaApp() {
  const pid = existsSync(PID_FILE) ? Number(readFileSync(PID_FILE, 'utf8')) : 0;
  rmSync(PID_FILE, { force: true });
  // il PID salvato potrebbe essere stato riusato da un altro programma: si ferma solo se è node
  if (!pid || !eNode(pid)) {
    console.log("L'app non è in esecuzione.");
    return;
  }
  spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  console.log('App fermata.');
}

async function avviaApp(cfg) {
  fermaApp();
  controllaDocker();
  if (statoContainer(cfg.container) !== 'true') {
    throw new Uscita(`Il database (${cfg.container}) non è acceso: usa comandi\\avvia-locale.bat.`);
  }
  const portaDb = portaReale(cfg) ?? cfg.portaDb;
  if (await portaOccupata(cfg.portaApp)) {
    throw new Uscita(`La porta ${cfg.portaApp} è già usata da un altro programma: chiudilo o cambia PORTA nel file .env.`);
  }

  mkdirSync(LOCALE, { recursive: true });
  const log = openSync(LOG_FILE, 'w');
  const server = spawn(process.execPath, [join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    detached: true, // resta acceso anche quando si chiude la finestra del comando
    windowsHide: true,
    stdio: ['ignore', log, log],
    env: { ...process.env, DATABASE_URL: urlDatabase(portaDb), PORT: String(cfg.portaApp) },
  });
  writeFileSync(PID_FILE, String(server.pid));
  let chiuso = false;
  server.once('exit', () => { chiuso = true; });
  server.unref();

  const url = `http://localhost:${cfg.portaApp}`;
  console.log("Avvio l'app...");
  for (let i = 0; i < ATTESA_S; i++) {
    await pausa(1000);
    if (chiuso) {
      rmSync(PID_FILE, { force: true });
      throw new Uscita(`L'app si è chiusa subito. Ultime righe di .locale\\server.log:\n${ultimeRighe(LOG_FILE)}`);
    }
    try {
      await fetch(`${url}/api/me`); // qualsiasi risposta (anche 401) vuol dire che il server è su
      console.log(`\nSpesa è in esecuzione: ${url}`);
      console.log('Log: .locale\\server.log   Per fermarla: comandi\\ferma-locale.bat');
      spawn('explorer.exe', [url], { detached: true, stdio: 'ignore' }).unref();
      return;
    } catch { /* non ancora pronto */ }
  }
  throw new Uscita(`L'app non risponde dopo ${ATTESA_S} secondi. Ultime righe di .locale\\server.log:\n${ultimeRighe(LOG_FILE)}`);
}

function ferma(cfg) {
  fermaApp();
  if (dockerAttivo() !== 'attivo') return; // senza Docker acceso il container non può essere in esecuzione
  if (statoContainer(cfg.container) === 'true') {
    docker(['stop', cfg.container]);
    console.log(`Database (${cfg.container}) fermato. I dati restano nel volume ${cfg.container}-dati.`);
  } else {
    console.log(`Il database (${cfg.container}) non è acceso.`);
  }
}

// i test del server usano PGlite (Postgres in memoria): non serve il container
function verifica() {
  console.log('\nControllo del codice, test e build (npm run ci)...\n');
  const r = spawnSync('npm', ['run', 'ci'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Uscita('Qualche controllo non è passato: leggi i messaggi qui sopra.');
  console.log('\nTutto a posto: lint, controlli, test e build superati.');
}

const AZIONI = { db: avviaDb, app: avviaApp, 'ferma-app': fermaApp, ferma, verifica };

try {
  const azione = AZIONI[process.argv[2]];
  if (!azione) throw new Uscita(`Azione sconosciuta: ${process.argv[2] ?? '(nessuna)'}. Usa: ${Object.keys(AZIONI).join(', ')}.`);
  const cfg = leggiConfig(ROOT);
  if (cfg.predefiniti.length) console.log(`Nel file .env mancano ${cfg.predefiniti.join(', ')}: uso i valori predefiniti.`);
  await azione(cfg);
  process.exit(0); // non aspettare l'app avviata in background
} catch (e) {
  console.error(`\nERRORE: ${e.message}`);
  process.exit(e.codice ?? 1);
}
