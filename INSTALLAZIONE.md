# Spesa: installazione e sviluppo

Questa pagina è per chi vuole provare Spesa sul proprio computer, metterla online o modificarne il codice.
Per scoprire cosa fa l'app, torna alla [presentazione](README.md).

Spesa è una web app (PWA): lista condivisa in tempo reale, modalità supermercato con reparti, storico
per casa e suggerimenti basati sulle abitudini di acquisto.

## Stack

| Parte | Scelta | Perché |
|---|---|---|
| Frontend | **Svelte 5 + Vite** | bundle piccolo (~35 kB gzip), veloce sui telefoni economici; tipi JSDoc controllati da svelte-check |
| Backend | **Node + Express** (`server/app.js`) | gira come funzione serverless su Vercel o come server normale |
| Database | **PostgreSQL** (Neon in produzione) | migrazioni a versioni in `server/migrations/`, `npm run migrate` le applica |
| Sincronizzazione | contatori di modifica per casa, aggiornati da trigger, + richiesta ogni 3 s ad app aperta | funziona su serverless; le modifiche arrivano in 1–3 s; dopo 10 minuti senza tocchi si ferma |
| Offline | service worker generato dalla build + coda locale (`web/src/lib/outbox.js`) | spunte, aggiunte e quantità fatte senza rete vengono inviate al ritorno |

## Mettere online gratis: Vercel + Neon

Servono tre account gratuiti: GitHub, Vercel, Neon (ci si può registrare su Neon direttamente da Vercel).

1. **Vercel → Add New → Project**, importa questo repository (può restare privato).
   Le impostazioni di build sono già in `vercel.json`: non cambiare nulla e **non** premere ancora Deploy
   se ti chiede le variabili; se il primo deploy fallisce per il database va bene, si rifà al punto 3.
2. Nel progetto: **Storage → Create Database → Neon** (piano Free), regione vicina (es. Frankfurt),
   e collegalo al progetto **solo per l'ambiente Production**. Vercel aggiunge da solo `DATABASE_URL`.
   I deploy di anteprima (Preview) non applicano migrazioni: se un giorno servono, usa un branch Neon dedicato.
3. **Deployments → ⋯ → Redeploy.** Durante la build vengono applicate le migrazioni e caricato il catalogo
   (dopo la build dell'app: se questa fallisce, il database non cambia). Le migrazioni usano la
   connessione diretta (`DATABASE_URL_UNPOOLED`, aggiunta da Vercel insieme a `DATABASE_URL`).
4. Apri l'indirizzo `https://<nome>.vercel.app` dal telefono, registrati e aggiungi l'app
   alla schermata Home (Safari: Condividi → Aggiungi a Home; Chrome: menu → Installa app).

A ogni `git push` su `main` Vercel ripubblica da solo; i telefoni mostrano «È disponibile una nuova
versione» con il pulsante «Aggiorna».

Chiunque abbia l'indirizzo può registrarsi, ma ogni account vede **solo** le case di cui è membro:
il server controlla l'appartenenza a ogni richiesta. Si entra in una casa solo con un link d'invito
(monouso, valido 7 giorni) e qualsiasi membro può rimuovere gli altri.

## Comandi rapidi (Windows)

Nella cartella `comandi/` ci sono cinque file da lanciare con un doppio clic. Servono
[Node.js](https://nodejs.org) 20 o successivo e, per l'avvio in locale,
[Docker Desktop](https://www.docker.com/products/docker-desktop/) acceso.

| Comando | Cosa fa |
|---|---|
| `zip-progetto.bat` | Crea `backup\spesa-<data>_<ora>.zip` con tutto il progetto, compresi `.git` e `.env`, senza `node_modules`, `web\dist`, `backup` e `.locale`. È lo zip da passarsi. |
| `monta-progetto.bat` | Da lanciare dopo aver estratto uno zip: installa le dipendenze (`npm ci`) e fa la build. |
| `avvia-locale.bat` | Crea o avvia il container Postgres, esegue `monta-progetto`, avvia l'app in background e apre il browser su `http://localhost:3000`. |
| `verifica.bat` | Lint, controllo dei tipi, tutti i test e build, come la CI di GitHub. Da lanciare prima di caricare il codice. Non serve Docker. |
| `ferma-locale.bat` | Ferma l'app e il container del database. Se non sono accesi non fa nulla. I dati restano nel volume Docker. |

Le impostazioni sono nel file `.env` (per crearlo copia `.env.example`; senza, valgono i valori predefiniti): `DOCKER_CONTAINER` (nome del container, creato se non esiste),
`DOCKER_PORTA` (porta del database sul PC, 5433 per non scontrarsi con un Postgres già installato) e
`PORTA` (porta dell'app). Il log dell'app è in `.locale\server.log`.

Quando si riceve uno zip è più pulito estrarlo in una cartella nuova: estraendolo sopra quella vecchia
restano i file che l'altro ha cancellato.

## Avvio in locale (manuale)

```bash
# 1. Database
createuser spesa -P            # password: spesa
createdb spesa -O spesa

# 2. Backend (porta 3000), applica le migrazioni all'avvio
npm ci && npm run dev

# 3. Frontend (porta 5173, inoltra /api al backend)
npm ci --prefix web && npm run dev:web
```

Variabili: `DATABASE_URL` (default `postgres://spesa:spesa@localhost:5432/spesa`; su Neon l'host `-pooler`),
`PORT` (default 3000), `SECURE_COOKIE=1` dietro HTTPS (su Vercel è automatico), `TRUST_PROXY` (numero di
proxy davanti al server, es. `1` con nginx: serve per l'IP vero nei limiti di accesso; su Vercel non serve).

Per cambiare lo schema aggiungi un file `server/migrations/NNN_descrizione.sql`, non modificare quelli
esistenti: ognuno viene applicato una sola volta, in ordine, in una transazione (tabella
`schema_migrations`, con un lock contro le esecuzioni parallele). Il catalogo globale
(`server/catalog.js`) viene ricaricato solo quando il suo contenuto cambia.

Su un server proprio: `npm run build && npm start` serve API e frontend sulla stessa porta.

## Test e controlli

```bash
npm ci && npm ci --prefix web   # dipendenze, comprese quelle per i test
npm test                        # test del backend (test/) e del frontend (web/test/)
npm run lint                    # ESLint su backend e frontend
npm run check                   # lint + svelte-check + test
npm run ci                      # check + build: lo stesso che gira in CI
```

I test del backend usano PGlite, un Postgres in memoria: non serve un database installato.
La CI di GitHub (`.github/workflows/ci.yml`) esegue `npm run ci` a ogni push su `main` e a ogni pull request.

## Sicurezza

- Password con scrypt; nel database le sessioni sono salvate solo come `sha256(token)`.
  Sessioni di 60 giorni, rinnovate quando ne mancano meno di 30.
- Limite ai tentativi: 10 password sbagliate per la stessa email e 50 per rete ogni 15 minuti,
  10 registrazioni per rete all'ora. Il tentativo si registra prima di controllare la password, così
  anche una raffica di richieste in parallelo viene fermata.
- Ogni richiesta verifica sessione e appartenenza alla casa in una sola query.
- Le richieste che modificano dati richiedono l'header `X-Requested-With: spesa` oppure
  `Sec-Fetch-Site: same-origin` (oltre al cookie SameSite=Lax).
- Header: CSP restrittiva, `frame-ancestors 'none'`, `Referrer-Policy: no-referrer` (il token d'invito
  è nell'URL), `nosniff`. Sono sia in `vercel.json` sia in Express (`server/headers.js`).
- Input sbagliati rispondono 400/409, mai 500. Nomi limitati a 60 caratteri.
- Inviti monouso, validi 7 giorni; rimuovere un membro invalida i suoi inviti non usati.

## Cosa c'è (MVP)

1. **Account, case, inviti**: alla registrazione si crea anche la propria casa (chi arriva da un invito
   entra invece nella casa che lo ha invitato). Gli inviti sono link
   `/invito/<token>`, validi 7 giorni, monouso. Un utente può stare in più case e sceglie quella attiva.
   Ogni membro può rimuovere gli altri; chi viene rimosso perde subito l'accesso.
2. **Lista condivisa** che si aggiorna da sola sugli altri telefoni (entro ~3 s), con indicatore di connessione.
3. **Catalogo** di ~490 prodotti con emoji in 18 reparti, ricerca senza accenti. Ogni casa può creare
   prodotti propri (dalla ricerca o con "➕ Nuovo prodotto" in un reparto), con reparto obbligatorio e
   icona a scelta, e modificarli o eliminarli con la matita ✎.
4. **Modalità SPESA**: schede "Da prendere" / "Presi", raggruppamento per reparto (ordine fisso),
   spunta con un tocco, "Fine spesa": i presi vanno nello storico, i non presi restano in lista.
5. **Storico** per casa, raggruppato per giorno, con chi ha fatto la spesa; un tocco rimette un prodotto in lista.

Già incluso oltre l'MVP:
- **Suggerimenti v1 + v2** (`GET /api/suggestions`): con almeno 3 giorni di acquisto si calcola
  l'intervallo medio e il prodotto viene proposto quando sono passati ≥85% dei giorni (bordo arancione);
  gli altri sono ordinati per frequenza smorzata dalla distanza nel tempo.
- **Offline**: l'app si apre senza rete (file in cache + ultima lista salvata), e spunte, aggiunte,
  rimozioni e quantità vanno in una coda che si svuota al ritorno della connessione. Le modifiche usano
  lo stato finale (non "inverti"), quindi riprovarle è sicuro. Gli errori temporanei (rete, 5xx, sessione
  scaduta) fermano la coda senza perdere nulla; solo gli errori definitivi (4xx) scartano una voce. Una
  modifica che riceve sempre 5xx mentre il resto del server risponde viene scartata dopo 5 tentativi, con
  un avviso. «Fine spesa» invia prima le spunte in coda; senza rete lo dice e la spesa resta aperta.
- **«Annulla»** quando si toglie un prodotto dalla lista: lo rimette con la sua quantità.

## API

Tutte sotto `/api`, autenticate con cookie `sid` (httpOnly). Le rotte della casa usano la casa attiva
oppure l'header `X-Household-Id` (sempre verificando l'appartenenza; un valore non valido è un errore).

| Metodo | Rotta | |
|---|---|---|
| POST | `/auth/register` `/auth/login` `/auth/logout` | `register` accetta `invite` |
| GET | `/me` | utente, case con membri, casa attiva |
| POST | `/households`, `/households/active` | crea casa, cambia casa attiva |
| PATCH / POST | `/households/current`, `/households/current/leave` | rinomina, esci (casa vuota = eliminata) |
| DELETE | `/households/current/members/:id` | rimuove un membro |
| GET | `/poll` | contatori di modifica (lista, catalogo, storico, casa), nessuna query oltre all'autenticazione |
| POST / GET / POST | `/invites`, `/invites/:token`, `/invites/:token/accept` | |
| GET / POST / PATCH / DELETE | `/catalog`, `/products`, `/products/:id` | si modificano/eliminano solo i prodotti creati dalla casa (eliminati = nascosti, restano nello storico) |
| GET / POST / PATCH / DELETE | `/list`, `/list/:id` | operazioni ripetibili (coda offline) |
| POST | `/list/finish` | presi → storico, in una query |
| GET | `/history`, `/suggestions` | |

## Prossimi passi

- Ordine dei reparti per supermercato (tabella `stores` + `store_category_order`), oppure appreso
  dall'ordine delle spunte (`taken_at` è già salvato per ogni elemento).
- Notifiche web push ("Anna ha aggiunto 3 prodotti"), con raggruppamento per non disturbare.
- Creazione di prodotti nuovi anche offline (oggi serve la rete).
- Recupero password via email.
- Prezzi e totale della spesa; scansione dei codici a barre.
- Set di icone dedicato al posto delle emoji.
