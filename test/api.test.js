// Test dell'API (dalla versione dell'amico), adattati al database in memoria di startTestApp().
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { startTestApp, client, registered, productId, revs, resetAttempts } from './helpers.js';

let t, app, q;
beforeAll(async () => { t = await startTestApp(); ({ app, q } = t); });
afterAll(() => t.stop());
beforeEach(resetAttempts);

describe('account e sessioni', () => {
  it('la registrazione crea la casa e salva solo l\'hash del token', async () => {
    const { c, me } = await registered('Anna');
    expect(me.households).toHaveLength(1);
    expect(me.households[0].name).toBe('Casa di Anna');

    const cookie = c.agent.jar.getCookie('sid', { domain: '127.0.0.1', path: '/', secure: false, script: false });
    const token = cookie?.value;
    expect(token).toBeTruthy();
    const { rows } = await q(`SELECT token_hash FROM sessions WHERE user_id=$1`, [me.user.id]);
    expect(rows[0].token_hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(rows.some((r) => r.token_hash === token)).toBe(false);
  });

  it('nomi lunghi vengono tagliati, email doppia → 409', async () => {
    const { me, email } = await registered('A'.repeat(500));
    expect(me.user.name).toHaveLength(60);
    const r = await client().post('/api/auth/register', { name: 'X', email, password: 'password1' });
    expect(r.status).toBe(409);
  });

  it('login: password sbagliata 401, dopo 10 tentativi 429 anche con quella giusta', async () => {
    const { email } = await registered('Bruno');
    const c = client();
    expect((await c.post('/api/auth/login', { email, password: 'sbagliata' })).status).toBe(401);
    for (let i = 0; i < 9; i++) await c.post('/api/auth/login', { email, password: 'sbagliata' });
    expect((await c.post('/api/auth/login', { email, password: 'password1' })).status).toBe(429);
    await resetAttempts();
    expect((await c.post('/api/auth/login', { email, password: 'password1' })).status).toBe(200);
  });

  it('la sessione viene rinnovata quando mancano meno di 30 giorni', async () => {
    const { c, me } = await registered('Carla');
    await q(`UPDATE sessions SET expires_at = now() + interval '5 days' WHERE user_id=$1`, [me.user.id]);
    const r = await c.get('/api/me');
    expect(r.status).toBe(200);
    expect(r.headers['set-cookie']?.join()).toMatch(/sid=/);
    const { rows } = await q(`SELECT expires_at > now() + interval '55 days' AS renewed FROM sessions WHERE user_id=$1`, [me.user.id]);
    expect(rows[0].renewed).toBe(true);
  });

  it('a ogni accesso si cancellano le sessioni scadute di tutti, anche di chi non torna più', async () => {
    const { me: elsa } = await registered('Elsa');
    const { email } = await registered('Fabio');
    await q(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('scaduta', $1, now() - interval '1 day')`, [elsa.user.id]);

    expect((await client().post('/api/auth/login', { email, password: 'password1' })).status).toBe(200);

    const { rows } = await q(`SELECT token_hash FROM sessions WHERE user_id=$1`, [elsa.user.id]);
    expect(rows).toHaveLength(1); // resta la sessione ancora valida
    expect(rows[0].token_hash).not.toBe('scaduta');
  });

  it('logout: la sessione non vale più', async () => {
    const { c } = await registered('Dario');
    await c.post('/api/auth/logout');
    expect((await c.get('/api/me')).status).toBe(401);
  });

  it('protezione CSRF: una richiesta dello stesso sito senza header passa (telefoni con la versione online)', async () => {
    const r = await request(app).post('/api/auth/login').set('sec-fetch-site', 'same-origin')
      .send({ email: 'nessuno@test.it', password: 'x' });
    expect(r.status).toBe(401);
  });

  it('protezione CSRF: una richiesta da un altro sito viene rifiutata', async () => {
    const r = await request(app).post('/api/auth/login').set('sec-fetch-site', 'cross-site')
      .send({ email: 'nessuno@test.it', password: 'x' });
    expect(r.status).toBe(403);
  });

  it('protezione CSRF: senza Sec-Fetch-Site (Safari prima di iOS 16.4) passa se Origin è il sito stesso', async () => {
    const r = await request(app).post('/api/auth/login').set('host', 'spesa.example').set('origin', 'http://spesa.example')
      .send({ email: 'nessuno@test.it', password: 'x' });
    expect(r.status).toBe(401);
  });

  it('protezione CSRF: Origin con lo stesso nome ma un altro protocollo viene rifiutata', async () => {
    const r = await request(app).post('/api/auth/login').set('host', 'spesa.example').set('origin', 'https://spesa.example')
      .send({ email: 'nessuno@test.it', password: 'x' });
    expect(r.status).toBe(403);
  });

  it('protezione CSRF: se il browser dice che la richiesta viene da un altro sito, Origin non basta', async () => {
    const r = await request(app).post('/api/auth/login').set('host', 'spesa.example').set('origin', 'http://spesa.example')
      .set('sec-fetch-site', 'same-site').send({ email: 'nessuno@test.it', password: 'x' });
    expect(r.status).toBe(403);
  });

  it('protezione CSRF: con Origin di un altro sito viene rifiutata', async () => {
    const r = await request(app).post('/api/auth/login').set('host', 'spesa.example').set('origin', 'http://altro.example')
      .send({ email: 'nessuno@test.it', password: 'x' });
    expect(r.status).toBe(403);
  });

  it('una spunta mandata dalla versione online (senza x-requested-with) viene salvata', async () => {
    const { c, hid } = await registered('Ugo');
    const pid = await productId('Latte');
    const { id } = (await c.post('/api/list', { product_id: pid })).body;
    // la richiesta come la manda la pagina vecchia: cookie e casa, ma senza x-requested-with
    const r = await c.agent.patch(`/api/list/${id}`).set('x-household-id', String(hid))
      .set('sec-fetch-site', 'same-origin').send({ status: 'taken' });
    expect(r.status).toBe(200);
    expect((await c.get('/api/list')).body.find((i) => i.id === id).status).toBe('taken');
  });

  it('protezione CSRF: senza header le modifiche sono rifiutate', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'x@y.it', password: 'password1' });
    expect(r.status).toBe(403);
  });
});

describe('inviti', () => {
  it('registrarsi da un invito valido fa entrare solo in quella casa', async () => {
    const a = await registered('Elena');
    const { token } = (await a.c.post('/api/invites')).body;
    const b = await registered('Franco', { invite: token });
    expect(b.me.households.map((h) => h.id)).toEqual([a.hid]); // niente "Casa di Franco" vuota
    expect(b.hid).toBe(a.hid);
  });

  it('un invito si usa una volta sola; con uno già usato ci si registra con la propria casa', async () => {
    const a = await registered('Gina');
    const { token } = (await a.c.post('/api/invites')).body;
    await registered('Ugo', { invite: token });
    const late = await registered('Ivo', { invite: token });
    expect(late.me.households).toHaveLength(1);
    expect(late.me.households[0].name).toBe('Casa di Ivo');
    expect((await late.c.post(`/api/invites/${token}/accept`)).status).toBe(410);
  });

  it('chi ha già un account accede e accetta l\'invito', async () => {
    const a = await registered('Lia');
    const b = await registered('Max');
    const { token } = (await a.c.post('/api/invites')).body;
    expect((await b.c.post(`/api/invites/${token}/accept`)).status).toBe(200);
    const me = (await b.c.get('/api/me')).body;
    expect(me.activeHouseholdId).toBe(a.hid);
    expect(me.households).toHaveLength(2);
  });

  it('rimuovere un membro invalida i suoi inviti non usati', async () => {
    const a = await registered('Nora');
    const { token: t1 } = (await a.c.post('/api/invites')).body;
    const b = await registered('Otto', { invite: t1 });
    const { token: t2 } = (await b.c.post('/api/invites')).body;
    expect((await a.c.del(`/api/households/current/members/${b.me.user.id}`)).status).toBe(200);
    expect((await b.c.get('/api/list', a.hid)).status).toBe(403);
    const info = (await client().get(`/api/invites/${t2}`)).body;
    expect(info.valid).toBe(false);
  });

  it('chi viene rimosso non vede più la casa, nemmeno tra le sue', async () => {
    const a = await registered('Rita');
    const { token } = (await a.c.post('/api/invites')).body;
    const b = await registered('Sara', { invite: token });
    await a.c.del(`/api/households/current/members/${b.me.user.id}`);
    const me = (await b.c.get('/api/me')).body;
    expect(me.households.map((h) => h.id)).not.toContain(a.hid);
  });

  it('senza sessione le rotte della casa rispondono 401', async () => {
    expect((await client().get('/api/list')).status).toBe(401);
  });
});

describe('separazione tra case', () => {
  it('un utente non vede né modifica la lista di un\'altra casa', async () => {
    const a = await registered('Pia');
    const b = await registered('Quinto');
    const { id } = (await a.c.post('/api/list', { product_id: await productId('Latte') })).body;

    expect((await b.c.get('/api/list', a.hid)).status).toBe(403);
    expect((await b.c.get('/api/poll', a.hid)).status).toBe(403);
    expect((await b.c.post('/api/households/active', { id: a.hid })).status).toBe(403);
    await b.c.patch(`/api/list/${id}`, { status: 'taken' });
    await b.c.del(`/api/list/${id}`);
    const list = (await a.c.get('/api/list')).body;
    expect(list).toHaveLength(1);
    expect(list[0].status).toBe('todo');
  });

  it('i prodotti creati da una casa non compaiono nelle altre', async () => {
    const a = await registered('Rita');
    const b = await registered('Sara');
    const cat = (await a.c.get('/api/catalog')).body.categories[0].id;
    const { id } = (await a.c.post('/api/products', { name: 'Ricetta segreta', category_id: cat })).body;
    const bCatalog = (await b.c.get('/api/catalog')).body.products;
    expect(bCatalog.some((p) => p.id === id)).toBe(false);
    expect((await b.c.post('/api/list', { product_id: id })).status).toBe(404);
    expect((await b.c.patch(`/api/products/${id}`, { name: 'x', category_id: cat })).status).toBe(404);
  });
});

describe('lista, spesa e sincronizzazione', () => {
  it('fine spesa: i presi vanno nello storico, gli altri restano; i contatori avanzano', async () => {
    const { c, hid } = await registered('Teo');
    const r0 = await revs(hid);
    const latte = (await c.post('/api/list', { product_id: await productId('Latte'), quantity: '2' })).body.id;
    await c.post('/api/list', { product_id: await productId('Uova') });
    await c.patch(`/api/list/${latte}`, { status: 'taken' });
    const r1 = await revs(hid);
    expect(r1.rev_list).toBeGreaterThan(r0.rev_list);

    const fin = (await c.post('/api/list/finish')).body;
    expect(fin.count).toBe(1);
    const list = (await c.get('/api/list')).body;
    expect(list.map((i) => i.name)).toEqual(['Uova']);
    const hist = (await c.get('/api/history')).body;
    expect(hist).toHaveLength(1);
    expect(hist[0]).toMatchObject({ name: 'Latte', quantity: '2' });
    const r2 = await revs(hid);
    expect(r2.rev_history).toBe(r1.rev_history + 1);

    const poll = (await c.get('/api/poll')).body;
    expect(poll).toMatchObject({ householdId: hid, list: r2.rev_list, history: r2.rev_history });
  });

  it('le operazioni sono ripetibili (coda offline)', async () => {
    const { c } = await registered('Ugo');
    const pid = await productId('Pane');
    const a = (await c.post('/api/list', { product_id: pid })).body.id;
    const b = (await c.post('/api/list', { product_id: pid })).body.id;
    expect(a).toBe(b);
    await c.patch(`/api/list/${a}`, { status: 'taken' });
    await c.patch(`/api/list/${a}`, { status: 'taken' });
    await c.del(`/api/list/${a}`);
    expect((await c.del(`/api/list/${a}`)).status).toBe(200);
    expect((await c.patch(`/api/list/${a}`, { status: 'todo' })).body.found).toBe(false);
  });

  it('una modifica che non tocca nulla non fa ricaricare gli altri telefoni', async () => {
    const { c, hid } = await registered('Vale');
    const before = await revs(hid);
    await c.patch('/api/list/999999', { status: 'taken' });
    expect((await revs(hid)).rev_list).toBe(before.rev_list);
  });
});

describe('prodotti della casa', () => {
  it('crea, rinomina, rifiuta doppioni, elimina (resta nello storico), rimette in lista', async () => {
    const { c, hid } = await registered('Walter');
    const cat = (await c.get('/api/catalog')).body.categories[0].id;
    const { id } = (await c.post('/api/products', { name: 'kombucha', category_id: cat, icon: '🧃' })).body;
    expect((await c.patch(`/api/products/${id}`, { name: 'Latte', category_id: cat })).status).toBe(409);
    expect((await c.patch(`/api/products/${id}`, { name: 'Kombucha zenzero', category_id: cat })).status).toBe(200);

    const item = (await c.post('/api/list', { product_id: id })).body.id;
    await c.patch(`/api/list/${item}`, { status: 'taken' });
    await c.post('/api/list/finish');
    await q(`UPDATE purchase_history SET purchased_at = now() - interval '3 days' WHERE household_id=$1`, [hid]);
    expect((await c.get('/api/suggestions')).body.some((s) => s.id === id)).toBe(true);

    expect((await c.del(`/api/products/${id}`)).status).toBe(200);
    expect((await c.get('/api/catalog')).body.products.some((p) => p.id === id)).toBe(false);
    expect((await c.get('/api/history')).body.some((h) => h.product_id === id)).toBe(true);
    // un prodotto eliminato non deve ricomparire tra i suggerimenti
    expect((await c.get('/api/suggestions')).body.some((s) => s.id === id)).toBe(false);

    // rimesso in lista dallo storico: torna nel catalogo
    expect((await c.post('/api/list', { product_id: id })).status).toBe(200);
    expect((await c.get('/api/catalog')).body.products.some((p) => p.id === id)).toBe(true);
  });

  it('i prodotti del catalogo globale non si modificano né eliminano', async () => {
    const { c } = await registered('Xena');
    const pid = await productId('Latte');
    expect((await c.del(`/api/products/${pid}`)).status).toBe(404);
  });
});

describe('suggerimenti', () => {
  it('propone un prodotto quando è passato il suo intervallo medio', async () => {
    const { c, hid, me } = await registered('Yuri');
    const pid = await productId('Latte');
    for (const d of [6, 11, 16, 21])
      await q(`INSERT INTO purchase_history (household_id, product_id, purchased_by, purchased_at) VALUES ($1, $2, $3, now() - make_interval(days => $4))`,
        [hid, pid, me.user.id, d]);
    const s = (await c.get('/api/suggestions')).body.find((x) => x.id === pid);
    expect(s).toMatchObject({ due: true, avgInterval: 5, times: 4 });
  });

  it('usa i giorni italiani: un acquisto alle 00:30 di oggi (ora italiana) non viene riproposto', async () => {
    const { c, hid, me } = await registered('Zoe');
    const pid = await productId('Pane');
    // 00:30 di oggi a Roma = 22:30 o 23:30 UTC di ieri
    await q(`INSERT INTO purchase_history (household_id, product_id, purchased_by, purchased_at)
             VALUES ($1, $2, $3, ((now() AT TIME ZONE 'Europe/Rome')::date + time '00:30') AT TIME ZONE 'Europe/Rome')`,
      [hid, pid, me.user.id]);
    expect((await c.get('/api/suggestions')).body.some((x) => x.id === pid)).toBe(false);
  });
});

describe('input non validi → 400, mai 500', () => {
  it.each([
    ['product_id non numerico', (c) => c.post('/api/list', { product_id: 'abc' })],
    ['id fuori intervallo', (c) => c.patch('/api/list/99999999999', { status: 'taken' })],
    ['id casa non numerico', (c) => c.post('/api/households/active', { id: 'x' })],
    ['header casa non valido', (c) => c.get('/api/list', 'abc')],
    ['stato non valido', (c) => c.patch('/api/list/1', { status: 'boh' })],
    ['reparto non valido', (c) => c.post('/api/products', { name: 'x', category_id: 99999999999 })],
  ])('%s', async (_name, call) => {
    const { c } = await registered('Err');
    const r = await call(c);
    expect(r.status).toBe(400);
    expect(r.body.error).toBeTruthy();
  });

  it('JSON malformato', async () => {
    const { c } = await registered('Json');
    const r = await c.agent.post('/api/list').set('x-requested-with', 'spesa').set('content-type', 'application/json').send('{rotto');
    expect(r.status).toBe(400);
  });

  it('rotta inesistente → 404 JSON', async () => {
    const r = await request(app).get('/api/non-esiste');
    expect(r.status).toBe(404);
    expect(r.body.error).toBeTruthy();
  });
});

describe('header di sicurezza', () => {
  it('ci sono CSP, Referrer-Policy e nosniff', async () => {
    const r = await request(app).get('/api/me');
    expect(r.headers['content-security-policy']).toMatch(/frame-ancestors 'none'/);
    expect(r.headers['referrer-policy']).toBe('no-referrer');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-powered-by']).toBeUndefined();
  });
});

describe('case', () => {
  it('casa lasciata dall\'ultimo membro viene eliminata', async () => {
    const { c, hid, email } = await registered('Solo');
    expect(email).toBeTruthy();
    await c.post('/api/households/current/leave');
    const { rowCount } = await q(`SELECT 1 FROM households WHERE id=$1`, [hid]);
    expect(rowCount).toBe(0);
    const me = (await c.get('/api/me')).body;
    expect(me.activeHouseholdId).toBeNull();
  });
});

