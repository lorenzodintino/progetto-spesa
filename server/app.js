import express from 'express';
import cookieParser from 'cookie-parser';
import { randomBytes, createHash, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { q, tx } from './db.js';
import { securityHeaders } from './headers.js';

const scrypt = promisify(_scrypt);

// ---------- configurazione ----------
const ON_VERCEL = !!process.env.VERCEL;
// cookie "secure" dietro HTTPS: automatico su Vercel, altrimenti SECURE_COOKIE=1
const SECURE_COOKIE = process.env.SECURE_COOKIE === '1' || ON_VERCEL;
const SESSION_DAYS = 60;
const SESSION_RENEW_DAYS = 30; // rinnova la sessione quando mancano meno di 30 giorni
const INVITE_DAYS = 7;
const TZ = 'Europe/Rome';
const MAX_INT = 2 ** 31 - 1;

export const app = express();
app.disable('x-powered-by');
// L'IP del client conta per i limiti ai tentativi (S1). Su Vercel arriva da X-Forwarded-For,
// che Vercel riscrive; su un server proprio quell'header lo scrive chiunque, quindi si crede
// solo al numero di proxy indicato in TRUST_PROXY (nessuno, se manca).
app.set('trust proxy', ON_VERCEL ? true : Number(process.env.TRUST_PROXY) || false);
app.use(express.json({ limit: '20kb' }));
app.use(cookieParser());

// Header di sicurezza (S3): su Vercel li manda vercel.json, anche per i file statici
if (!ON_VERCEL) app.use(securityHeaders);

// ---------- utilità ----------
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const newToken = (n = 32) => randomBytes(n).toString('base64url');
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

// Testo ripulito e tagliato
function text(v, max) {
  // eslint-disable-next-line no-control-regex -- toglie i caratteri di controllo dall'input
  return String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/\s+/g, ' ').slice(0, max);
}
// Intero positivo valido per una colonna INT, altrimenti errore 400
function intId(v, what = 'id') {
  const n = typeof v === 'number' ? v : /^\d+$/.test(String(v ?? '')) ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > MAX_INT) throw new HttpError(400, `${what} non valido`);
  return n;
}

async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}
async function checkPassword(pw, stored) {
  const [salt, key] = stored.split(':');
  const derived = await scrypt(pw, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(derived, Buffer.from(key, 'hex'));
}
// Usato quando l'email non esiste: stesso tempo di risposta di una password sbagliata.
// Calcolato alla prima richiesta, non all'avvio (avvio a freddo più rapido su Vercel).
let dummyHash;
const getDummyHash = () => (dummyHash ??= hashPassword('dummy-password-for-timing'));

// ---------- limiti ai tentativi (S1) ----------
// Contati nel database perché su Vercel ogni istanza ha la sua memoria. Un tentativo bloccato
// risponde 429 prima di scrypt, così chi prova a raffica non consuma nemmeno CPU.
const LOGIN_FAILS_PER_EMAIL = 10; // password sbagliate per la stessa email dalla stessa rete, in 15 minuti
const LOGIN_FAILS_PER_NET = 50;   // password sbagliate dalla stessa rete su qualunque email, in 15 minuti
const REGISTERS_PER_NET = 10;     // registrazioni dalla stessa rete, in un'ora

// Chi ha una rete IPv6 /64 può cambiare indirizzo a piacere: conta la rete, non l'indirizzo
function netOf(ip = '') {
  if (ip.startsWith('::ffff:')) return ip.slice(7); // IPv4 scritto come IPv6
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('%')[0].split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const groups = tail === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
  return `${groups.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, '') || '0').join(':')}::/64`;
}

// Prenota un tentativo: prima lo registra, poi conta quelli recenti della rete, lui compreso.
// Contare prima e registrare dopo non basta: richieste mandate tutte insieme vedrebbero lo stesso
// conteggio e passerebbero tutte. Così ognuna vede almeno quelle registrate prima di lei e oltre
// il limite non ne passa nessuna. Se tooMany(conteggi) è vero il tentativo si toglie (chi riprova
// mentre è bloccato non allunga il blocco) e ritorna false. Un tentativo di accesso resta registrato
// come fallito; se la password è giusta lo toglie la rotta.
async function reserveAttempt(kind, net, email, tooMany) {
  const { rows: [{ id }] } = await q(
    `INSERT INTO auth_attempts (kind, net, email) VALUES ($1, $2, $3) RETURNING id`, [kind, net, email]);
  const { rows: [counts] } = await q(
    `WITH old AS (DELETE FROM auth_attempts WHERE at < now() - interval '1 hour')
     SELECT count(*)::int AS hour,
            count(*) FILTER (WHERE at > now() - interval '15 minutes')::int AS net,
            count(*) FILTER (WHERE at > now() - interval '15 minutes' AND email = $3)::int AS email
     FROM auth_attempts WHERE kind = $1 AND net = $2 AND at > now() - interval '1 hour'`,
    [kind, net, email]);
  if (!tooMany(counts)) return true;
  await q(`DELETE FROM auth_attempts WHERE id = $1`, [id]);
  return false;
}

// ---------- sessioni ----------
async function createSession(res, userId) {
  const t = newToken();
  await q(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`,
    [sha256(t), userId, SESSION_DAYS]);
  // pulizia a ogni accesso: le sessioni scadute di tutti, anche di chi non torna più
  await q(`DELETE FROM sessions WHERE expires_at < now()`);
  setSessionCookie(res, t);
}
function setSessionCookie(res, t) {
  res.cookie('sid', t, { httpOnly: true, sameSite: 'lax', secure: SECURE_COOKIE, path: '/', maxAge: SESSION_DAYS * 864e5 });
}

// Protezione CSRF in più oltre a SameSite=Lax: le richieste che modificano dati devono avere
// un header che un form di un altro sito non può mandare senza permesso del browser, oppure
// Sec-Fetch-Site: same-origin, che il browser scrive da sé e nessuna pagina può falsificare.
// Il secondo caso serve ai telefoni che hanno ancora aperta la versione precedente dell'app,
// che non manda l'header: senza, le loro modifiche in coda verrebbero rifiutate e perse.
// I browser senza Sec-Fetch-Site (Safari prima di iOS 16.4) mandano comunque Origin, anche
// questo scritto dal browser: se è esattamente il sito stesso, protocollo compreso, la richiesta
// passa. Se invece il browser manda Sec-Fetch-Site, decide solo quello.
function sameOrigin(req) {
  const fetchSite = req.get('sec-fetch-site');
  if (fetchSite) return fetchSite === 'same-origin';
  const origin = req.get('origin');
  return !!origin && origin === `${req.protocol}://${req.get('host')}`;
}
app.use('/api', (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('x-requested-with') === 'spesa'
    || sameOrigin(req)) return next();
  next(new HttpError(403, 'Richiesta non consentita'));
});

// Una sola query: sessione + utente + appartenenza alla casa + contatori di sincronizzazione.
// L'header X-Household-Id permette alla coda offline di riferirsi alla casa in cui è nata la modifica.
const auth = wrap(async (req, res, next) => {
  const t = req.cookies.sid;
  if (!t || t.length > 100) throw new HttpError(401, 'Non autenticato');
  const header = req.get('x-household-id');
  const wanted = header ? intId(header, 'Casa') : null; // header sbagliato = errore, mai la casa attiva al suo posto
  const { rows } = await q(
    `SELECT u.id, u.name, u.email, u.active_household_id, s.expires_at,
            COALESCE($2::int, u.active_household_id) AS wanted_hid,
            h.id AS hid, h.rev_list, h.rev_catalog, h.rev_history, h.rev_household
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     LEFT JOIN memberships m ON m.user_id = u.id AND m.household_id = COALESCE($2::int, u.active_household_id)
     LEFT JOIN households h ON h.id = m.household_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`, [sha256(t), wanted]);
  const r = rows[0];
  if (!r) throw new HttpError(401, 'Non autenticato');
  req.user = { id: r.id, name: r.name, email: r.email, active_household_id: r.active_household_id };
  req.ctx = r;
  // rinnovo della sessione per chi usa l'app con continuità
  if (r.expires_at - Date.now() < SESSION_RENEW_DAYS * 864e5) {
    await q(`UPDATE sessions SET expires_at = now() + make_interval(days => $2) WHERE token_hash = $1`,
      [sha256(t), SESSION_DAYS]);
    setSessionCookie(res, t);
  }
  next();
});

// Richiede una casa di cui l'utente è membro: imposta req.hid
function household(req, _res, next) {
  if (!req.ctx.wanted_hid) return next(new HttpError(400, 'Nessuna casa attiva'));
  if (!req.ctx.hid) return next(new HttpError(403, 'Non sei membro di questa casa'));
  req.hid = req.ctx.hid;
  next();
}

async function createHousehold(db, userId, name) {
  const { rows } = await db.query(`INSERT INTO households (name, created_by) VALUES ($1, $2) RETURNING id`, [name, userId]);
  await db.query(`INSERT INTO memberships (user_id, household_id) VALUES ($1, $2)`, [userId, rows[0].id]);
  await db.query(`UPDATE users SET active_household_id=$1 WHERE id=$2`, [rows[0].id, userId]);
  return rows[0].id;
}

// Invito bloccato per la transazione corrente; ritorna { inv, error }
async function lockInvite(db, inviteToken) {
  const { rows } = await db.query(`SELECT * FROM invites WHERE token=$1 FOR UPDATE`, [text(inviteToken, 100)]);
  const inv = rows[0];
  if (!inv) return { error: new HttpError(404, 'Invito non trovato') };
  if (inv.used) return { inv, error: new HttpError(410, 'Invito già usato') };
  if (inv.expires_at < new Date()) return { inv, error: new HttpError(410, 'Invito scaduto') };
  return { inv };
}
async function joinHousehold(db, inv, userId) {
  await db.query(`INSERT INTO memberships (user_id, household_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [userId, inv.household_id]);
  await db.query(`UPDATE invites SET used=true, used_by=$1 WHERE id=$2`, [userId, inv.id]);
  await db.query(`UPDATE users SET active_household_id=$1 WHERE id=$2`, [inv.household_id, userId]);
}

// ---------- auth ----------
app.post('/api/auth/register', wrap(async (req, res) => {
  const name = text(req.body.name, 60);
  const email = text(req.body.email, 254).toLowerCase();
  const password = String(req.body.password ?? '');
  const invite = req.body.invite ? String(req.body.invite) : null;
  if (!name) throw new HttpError(400, 'Scrivi il tuo nome');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Email non valida');
  if (password.length < 8) throw new HttpError(400, 'La password deve avere almeno 8 caratteri');
  if (password.length > 200) throw new HttpError(400, 'Password troppo lunga');

  if (!(await reserveAttempt('register', netOf(req.ip), null, (n) => n.hour > REGISTERS_PER_NET)))
    throw new HttpError(429, "Troppe registrazioni da questa rete: riprova tra un'ora");

  const hash = await hashPassword(password);
  const userId = await tx(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id`, [name, email, hash]);
    if (!rows[0]) throw new HttpError(409, 'Email già registrata: usa "Accedi"');
    const id = rows[0].id;
    // con un invito valido si entra in quella casa; altrimenti si crea la propria
    const { inv, error } = invite ? await lockInvite(db, invite) : { error: true };
    if (!error) await joinHousehold(db, inv, id);
    else await createHousehold(db, id, `Casa di ${name}`.slice(0, 60));
    return id;
  });
  await createSession(res, userId);
  res.json({ ok: true });
}));

app.post('/api/auth/login', wrap(async (req, res) => {
  const email = text(req.body.email, 254).toLowerCase();
  const password = String(req.body.password ?? '').slice(0, 200);
  const net = netOf(req.ip);
  const tooMany = (n) => n.email > LOGIN_FAILS_PER_EMAIL || n.net > LOGIN_FAILS_PER_NET; // conteggi con questo tentativo
  if (!(await reserveAttempt('login', net, email, tooMany)))
    throw new HttpError(429, "Troppi tentativi di accesso: riprova tra un quarto d'ora");
  const { rows } = await q(`SELECT id, password_hash FROM users WHERE email=$1`, [email]);
  const ok = await checkPassword(password, rows[0]?.password_hash ?? await getDummyHash());
  if (!rows[0] || !ok) throw new HttpError(401, 'Email o password errate');
  // accesso riuscito: né questo tentativo né le password sbagliate di prima contano più
  await q(`DELETE FROM auth_attempts WHERE kind = 'login' AND net = $1 AND email = $2`, [net, email]);
  await createSession(res, rows[0].id);
  res.json({ ok: true });
}));

app.post('/api/auth/logout', wrap(async (req, res) => {
  if (req.cookies.sid) await q(`DELETE FROM sessions WHERE token_hash=$1`, [sha256(req.cookies.sid)]);
  res.clearCookie('sid', { path: '/' });
  res.json({ ok: true });
}));

app.get('/api/me', auth, wrap(async (req, res) => {
  const { rows: households } = await q(
    `SELECT h.id, h.name,
       (SELECT json_agg(json_build_object('id', u.id, 'name', u.name) ORDER BY m2.joined_at)
          FROM memberships m2 JOIN users u ON u.id = m2.user_id WHERE m2.household_id = h.id) AS members
     FROM memberships m JOIN households h ON h.id = m.household_id
     WHERE m.user_id = $1 ORDER BY m.joined_at`, [req.user.id]);
  const { id, name, email } = req.user;
  let active = req.user.active_household_id;
  // la casa attiva potrebbe non essere più valida (es. si è stati rimossi): passa alla prima disponibile
  if (!households.some((h) => h.id === active)) {
    active = households[0]?.id ?? null;
    await q(`UPDATE users SET active_household_id=$1 WHERE id=$2`, [active, id]);
  }
  res.set('Cache-Control', 'no-store');
  res.json({ user: { id, name, email }, households, activeHouseholdId: active });
}));

// ---------- case ----------
app.post('/api/households', auth, wrap(async (req, res) => {
  const name = text(req.body.name, 60);
  if (!name) throw new HttpError(400, 'Scrivi il nome della casa');
  const id = await tx((db) => createHousehold(db, req.user.id, name));
  res.json({ id });
}));

app.post('/api/households/active', auth, wrap(async (req, res) => {
  const hid = intId(req.body.id, 'Casa');
  const { rowCount } = await q(
    `UPDATE users SET active_household_id=$1 WHERE id=$2
       AND EXISTS (SELECT 1 FROM memberships WHERE user_id=$2 AND household_id=$1)`, [hid, req.user.id]);
  if (!rowCount) throw new HttpError(403, 'Non sei membro di questa casa');
  res.json({ ok: true });
}));

app.patch('/api/households/current', auth, household, wrap(async (req, res) => {
  const name = text(req.body.name, 60);
  if (!name) throw new HttpError(400, 'Scrivi il nome della casa');
  await q(`UPDATE households SET name=$1, rev_household = rev_household + 1 WHERE id=$2`, [name, req.hid]);
  res.json({ ok: true });
}));

app.post('/api/households/current/leave', auth, household, wrap(async (req, res) => {
  await tx(async (db) => {
    await db.query(`DELETE FROM memberships WHERE user_id=$1 AND household_id=$2`, [req.user.id, req.hid]);
    const { rows } = await db.query(
      `SELECT household_id FROM memberships WHERE user_id=$1 ORDER BY joined_at LIMIT 1`, [req.user.id]);
    await db.query(`UPDATE users SET active_household_id=$1 WHERE id=$2`, [rows[0]?.household_id ?? null, req.user.id]);
    // gli inviti di chi esce non valgono più; una casa senza membri viene eliminata
    await db.query(`UPDATE invites SET used=true WHERE household_id=$1 AND created_by=$2 AND NOT used`, [req.hid, req.user.id]);
    await db.query(`DELETE FROM households h WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM memberships WHERE household_id=h.id)`, [req.hid]);
  });
  res.json({ ok: true });
}));

// Rimuove un altro membro: tutti i membri hanno gli stessi permessi. Per uscire si usa "leave".
app.delete('/api/households/current/members/:id', auth, household, wrap(async (req, res) => {
  const memberId = intId(req.params.id, 'Membro');
  if (memberId === req.user.id) throw new HttpError(400, 'Per uscire usa "Lascia la casa"');
  const { rowCount } = await tx(async (db) => {
    const r = await db.query(`DELETE FROM memberships WHERE user_id=$1 AND household_id=$2`, [memberId, req.hid]);
    await db.query(`UPDATE invites SET used=true WHERE household_id=$1 AND created_by=$2 AND NOT used`, [req.hid, memberId]);
    return r;
  });
  if (!rowCount) throw new HttpError(404, 'Membro non trovato');
  res.json({ ok: true });
}));

// Contatori di modifica della casa: già letti dalla query di autenticazione, nessuna query in più
app.get('/api/poll', auth, household, (req, res) => {
  const c = req.ctx;
  res.set('Cache-Control', 'no-store');
  res.json({ householdId: c.hid, list: c.rev_list, catalog: c.rev_catalog, history: c.rev_history, household: c.rev_household });
});

// ---------- inviti ----------
app.post('/api/invites', auth, household, wrap(async (req, res) => {
  const t = newToken(18);
  await q(`INSERT INTO invites (household_id, token, created_by, expires_at)
           VALUES ($1, $2, $3, now() + make_interval(days => $4))`, [req.hid, t, req.user.id, INVITE_DAYS]);
  res.json({ token: t, expiresInDays: INVITE_DAYS });
}));

app.get('/api/invites/:token', wrap(async (req, res) => {
  const { rows } = await q(
    `SELECT h.name, i.used, i.expires_at < now() AS expired, u.name AS invited_by
     FROM invites i JOIN households h ON h.id = i.household_id LEFT JOIN users u ON u.id = i.created_by
     WHERE i.token=$1`, [text(req.params.token, 100)]);
  if (!rows[0]) throw new HttpError(404, 'Invito non trovato');
  res.set('Cache-Control', 'no-store');
  res.json({ household: rows[0].name, invitedBy: rows[0].invited_by, valid: !rows[0].used && !rows[0].expired });
}));

app.post('/api/invites/:token/accept', auth, wrap(async (req, res) => {
  await tx(async (db) => {
    const { inv, error } = await lockInvite(db, req.params.token);
    if (inv) {
      const { rowCount } = await db.query(
        `SELECT 1 FROM memberships WHERE user_id=$1 AND household_id=$2`, [req.user.id, inv.household_id]);
      if (rowCount) { // già membro: basta renderla attiva
        await db.query(`UPDATE users SET active_household_id=$1 WHERE id=$2`, [inv.household_id, req.user.id]);
        return;
      }
    }
    if (error) throw error;
    await joinHousehold(db, inv, req.user.id);
  });
  res.json({ ok: true });
}));

// ---------- catalogo ----------
app.get('/api/catalog', auth, household, wrap(async (req, res) => {
  const [{ rows: categories }, { rows: products }] = await Promise.all([
    q(`SELECT id, name, icon, aisle_order FROM categories ORDER BY aisle_order`),
    q(`SELECT id, name, icon, category_id, household_id IS NOT NULL AS custom FROM products
       WHERE (household_id IS NULL OR household_id=$1) AND NOT hidden
       ORDER BY sort_order NULLS LAST, name`, [req.hid]),
  ]);
  res.json({ categories, products });
}));

// Valida i campi di un prodotto della casa
async function productFields(body) {
  const name = text(body.name, 60);
  const icon = [...text(body.icon, 40)].slice(0, 4).join('') || '🛒';
  if (!name) throw new HttpError(400, 'Scrivi il nome del prodotto');
  if (body.category_id == null || body.category_id === '') throw new HttpError(400, 'Scegli il reparto');
  const categoryId = intId(body.category_id, 'Reparto');
  const { rowCount } = await q(`SELECT 1 FROM categories WHERE id=$1`, [categoryId]);
  if (!rowCount) throw new HttpError(400, 'Reparto non valido');
  return { name: name.charAt(0).toUpperCase() + name.slice(1), icon, categoryId };
}

app.post('/api/products', auth, household, wrap(async (req, res) => {
  const { name, icon, categoryId } = await productFields(req.body);
  const result = await tx(async (db) => {
    // se esiste già (globale o della casa) riusa quello
    const { rows } = await db.query(
      `SELECT id, household_id, hidden FROM products WHERE lower(name)=lower($1) AND (household_id IS NULL OR household_id=$2)
       ORDER BY household_id NULLS FIRST LIMIT 1 FOR UPDATE`, [name, req.hid]);
    const ex = rows[0];
    if (ex && ex.household_id && ex.hidden) {
      // era stato eliminato: torna nel catalogo con i dati nuovi
      await db.query(`UPDATE products SET hidden=false, name=$1, icon=$2, category_id=$3 WHERE id=$4`, [name, icon, categoryId, ex.id]);
      return { id: ex.id };
    }
    if (ex) return { id: ex.id, existing: true };
    const ins = await db.query(
      `INSERT INTO products (name, icon, category_id, household_id) VALUES ($1, $2, $3, $4) RETURNING id`,
      [name, icon, categoryId, req.hid]);
    return { id: ins.rows[0].id };
  });
  res.json(result);
}));

// Modifica un prodotto creato dalla casa (quelli del catalogo globale non si toccano)
app.patch('/api/products/:id', auth, household, wrap(async (req, res) => {
  const id = intId(req.params.id, 'Prodotto');
  const { name, icon, categoryId } = await productFields(req.body);
  await tx(async (db) => {
    const clash = await db.query(
      `SELECT household_id IS NULL AS global FROM products
       WHERE lower(name)=lower($1) AND id<>$2 AND (household_id IS NULL OR (household_id=$3 AND NOT hidden)) LIMIT 1`,
      [name, id, req.hid]);
    if (clash.rows[0]) throw new HttpError(409, clash.rows[0].global ? 'Questo prodotto esiste già nel catalogo' : 'Hai già un prodotto con questo nome');
    // un prodotto eliminato con lo stesso nome viene rinominato per liberare il nome
    await db.query(`UPDATE products SET name = name || ' (' || id || ')' WHERE lower(name)=lower($1) AND household_id=$2 AND hidden AND id<>$3`,
      [name, req.hid, id]);
    const { rowCount } = await db.query(
      `UPDATE products SET name=$1, icon=$2, category_id=$3 WHERE id=$4 AND household_id=$5 AND NOT hidden`,
      [name, icon, categoryId, id, req.hid]);
    if (!rowCount) throw new HttpError(404, 'Prodotto non trovato (solo i prodotti creati da voi sono modificabili)');
  });
  res.json({ ok: true });
}));

// Elimina un prodotto creato dalla casa: sparisce dal catalogo e dalla lista, resta nello storico
app.delete('/api/products/:id', auth, household, wrap(async (req, res) => {
  const id = intId(req.params.id, 'Prodotto');
  const { rowCount } = await tx(async (db) => {
    const r = await db.query(`UPDATE products SET hidden=true WHERE id=$1 AND household_id=$2 AND NOT hidden`, [id, req.hid]);
    if (r.rowCount) await db.query(`DELETE FROM list_items WHERE product_id=$1 AND household_id=$2`, [id, req.hid]);
    return r;
  });
  if (!rowCount) throw new HttpError(404, 'Prodotto non trovato (solo i prodotti creati da voi si possono eliminare)');
  res.json({ ok: true });
}));

// ---------- lista ----------
app.get('/api/list', auth, household, wrap(async (req, res) => {
  const { rows } = await q(
    `SELECT li.id, li.product_id, li.quantity, li.status, li.added_at, li.taken_at,
            p.name, p.icon, c.id AS category_id, c.name AS category, c.icon AS category_icon, c.aisle_order,
            u.name AS added_by
     FROM list_items li
     JOIN products p ON p.id = li.product_id
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN users u ON u.id = li.added_by
     WHERE li.household_id = $1
     ORDER BY c.aisle_order, p.sort_order NULLS LAST, p.name`, [req.hid]);
  res.set('Cache-Control', 'no-store');
  res.json(rows);
}));

// Aggiunge (o rimette "da prendere") un prodotto. Una sola query: verifica del prodotto,
// eventuale ritorno nel catalogo se era stato eliminato, inserimento.
app.post('/api/list', auth, household, wrap(async (req, res) => {
  const productId = intId(req.body.product_id, 'Prodotto');
  const quantity = text(req.body.quantity, 40);
  const status = req.body.status === 'taken' ? 'taken' : 'todo';
  const { rows } = await q(
    `WITH p AS (
       SELECT id, hidden FROM products WHERE id=$2 AND (household_id IS NULL OR household_id=$1)
     ), unhide AS (
       UPDATE products SET hidden=false WHERE id IN (SELECT id FROM p WHERE hidden) RETURNING id
     )
     INSERT INTO list_items (household_id, product_id, quantity, added_by, status, taken_at)
     SELECT $1, p.id, $3, $4, $5, CASE WHEN $5 = 'taken' THEN now() END FROM p
     ON CONFLICT (household_id, product_id) DO UPDATE
       SET status=EXCLUDED.status, taken_at=EXCLUDED.taken_at,
           quantity = CASE WHEN EXCLUDED.quantity <> '' THEN EXCLUDED.quantity ELSE list_items.quantity END
     RETURNING id`, [req.hid, productId, quantity, req.user.id, status]);
  if (!rows[0]) throw new HttpError(404, 'Prodotto non trovato');
  res.json({ id: rows[0].id });
}));

app.patch('/api/list/:id', auth, household, wrap(async (req, res) => {
  const id = intId(req.params.id);
  const { status, quantity } = req.body;
  if (status !== undefined && !['todo', 'taken'].includes(status)) throw new HttpError(400, 'Stato non valido');
  const { rowCount } = await q(
    `UPDATE list_items SET
       status = COALESCE($1, status),
       taken_at = CASE WHEN $1 = 'taken' THEN COALESCE(taken_at, now()) WHEN $1 = 'todo' THEN NULL ELSE taken_at END,
       quantity = COALESCE($2, quantity)
     WHERE id=$3 AND household_id=$4`,
    [status ?? null, quantity !== undefined ? text(quantity, 40) : null, id, req.hid]);
  // nessun errore se non trovato: le operazioni della coda offline devono poter essere ripetute
  res.json({ ok: true, found: rowCount > 0 });
}));

app.delete('/api/list/:id', auth, household, wrap(async (req, res) => {
  const id = intId(req.params.id);
  await q(`DELETE FROM list_items WHERE id=$1 AND household_id=$2`, [id, req.hid]);
  res.json({ ok: true });
}));

// Fine spesa: i presi vanno nello storico, i non presi restano in lista. Una sola query.
app.post('/api/list/finish', auth, household, wrap(async (req, res) => {
  const { rowCount } = await q(
    `WITH moved AS (
       DELETE FROM list_items WHERE household_id=$1 AND status='taken'
       RETURNING product_id, quantity, taken_at
     )
     INSERT INTO purchase_history (household_id, product_id, quantity, purchased_by, purchased_at)
     SELECT $1, product_id, quantity, $2, COALESCE(taken_at, now()) FROM moved`, [req.hid, req.user.id]);
  res.json({ ok: true, count: rowCount });
}));

// ---------- storico ----------
app.get('/api/history', auth, household, wrap(async (req, res) => {
  const { rows } = await q(
    `SELECT ph.id, ph.purchased_at, ph.quantity, p.id AS product_id, p.name, p.icon, u.name AS purchased_by
     FROM purchase_history ph JOIN products p ON p.id = ph.product_id LEFT JOIN users u ON u.id = ph.purchased_by
     WHERE ph.household_id=$1 ORDER BY ph.purchased_at DESC LIMIT 500`, [req.hid]);
  res.json(rows);
}));

// ---------- suggerimenti ----------
// v1: frequenza + recenza. v2: intervallo medio tra acquisti, proposto quando "è il momento".
// I giorni sono quelli italiani (un acquisto alle 00:30 conta per il giorno giusto).
app.get('/api/suggestions', auth, household, wrap(async (req, res) => {
  const { rows } = await q(
    `WITH today AS (SELECT (now() AT TIME ZONE $2)::date AS d),
     days AS (
       SELECT product_id, (purchased_at AT TIME ZONE $2)::date AS d FROM purchase_history
       WHERE household_id=$1 AND purchased_at > now() - interval '365 days'
       GROUP BY product_id, (purchased_at AT TIME ZONE $2)::date
     ), stats AS (
       SELECT product_id, count(*)::int AS times, max(d) AS last_date,
              CASE WHEN count(*) >= 3 THEN (max(d) - min(d))::float / (count(*) - 1) END AS avg_interval
       FROM days GROUP BY product_id
     )
     SELECT p.id, p.name, p.icon, p.category_id, s.times, s.avg_interval,
            ((SELECT d FROM today) - s.last_date) AS days_since
     FROM stats s JOIN products p ON p.id = s.product_id AND NOT p.hidden
     WHERE NOT EXISTS (SELECT 1 FROM list_items li WHERE li.household_id=$1 AND li.product_id=s.product_id)
       AND (SELECT d FROM today) - s.last_date >= 1`, [req.hid, TZ]);

  const out = rows.map((r) => {
    const due = r.avg_interval != null && r.avg_interval >= 1 && r.days_since >= r.avg_interval * 0.85;
    const score = due
      ? 100 + r.days_since / r.avg_interval
      : r.times / (1 + r.days_since / 14); // frequenza smorzata dalla distanza nel tempo
    return {
      id: r.id, name: r.name, icon: r.icon, category_id: r.category_id, times: r.times, daysSince: r.days_since,
      avgInterval: r.avg_interval ? Math.round(r.avg_interval) : null, due, score,
    };
  }).sort((a, b) => b.score - a.score).slice(0, 15);
  res.json(out);
}));

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Non trovato')));

// ---------- errori ----------
// Errori di Postgres dovuti a input sbagliati → 400/409 invece di 500
const PG_ERRORS = {
  '22P02': [400, 'Dati non validi'], // sintassi non valida (es. testo al posto di un numero)
  '22003': [400, 'Numero fuori intervallo'],
  '22001': [400, 'Testo troppo lungo'],
  '23505': [409, 'Esiste già'], // violazione di unicità (anche per richieste concorrenti)
  '23503': [400, 'Riferimento non valido'],
};
app.use((err, _req, res, _next) => {
  let status = err.status, message = err.message;
  if (err instanceof HttpError) {
    // già pronto
  } else if (PG_ERRORS[err.code]) {
    [status, message] = PG_ERRORS[err.code];
  } else if (err.type === 'entity.parse.failed') {
    [status, message] = [400, 'Richiesta non valida'];
  } else if (err.type === 'entity.too.large') {
    [status, message] = [413, 'Richiesta troppo grande'];
  } else {
    console.error(err);
    [status, message] = [500, 'Errore del server, riprova tra poco'];
  }
  res.status(status).json({ error: message });
});

export default app;
