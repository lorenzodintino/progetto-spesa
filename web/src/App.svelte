<script>
  import { app, loadMe, loadHousehold, api, toast, closeToast, errorMessage } from './lib/store.svelte.js';
  import Auth from './lib/Auth.svelte';
  import Spesa from './lib/Spesa.svelte';
  import Lista from './lib/Lista.svelte';
  import Casa from './lib/Casa.svelte';
  import Storico from './lib/Storico.svelte';
  import Icon from './lib/Icon.svelte';
  import { theme, toggleTheme } from './lib/tema.svelte.js';

  const VIEWS = ['spesa', 'lista', 'storico', 'casa'];
  const saved = localStorage.getItem('spesa:view') ?? '';
  /** @type {import('./lib/types').View} */
  let view = $state(VIEWS.includes(saved) ? /** @type {import('./lib/types').View} */ (saved) : 'lista');
  $effect(() => localStorage.setItem('spesa:view', view));
  // cambiando schermata si riparte dall'alto, non da metà della precedente
  let firstView = true;
  $effect(() => {
    view;
    if (!firstView) window.scrollTo(0, 0);
    firstView = false;
  });

  // Link d'invito: /invito/<token>
  const inviteToken = location.pathname.match(/^\/invito\/([\w-]+)/)?.[1] ?? null;
  /** @type {import('./lib/types').Invite | null} */
  let invite = $state(null);
  let inviteHandled = $state(false);

  const activeHousehold = $derived(app.me?.households.find((h) => h.id === app.me?.activeHouseholdId));

  async function start() {
    if (inviteToken) invite = await api(`/invites/${inviteToken}`).catch((e) => ({ error: e.message }));
    await loadMe();
    if (app.me && !inviteToken) await loadHousehold();
  }
  start();

  async function acceptInvite() {
    try {
      await api(`/invites/${inviteToken}/accept`, { method: 'POST' });
      toast(`Sei entrato in ${invite?.household}`);
    } catch (e) {
      toast(errorMessage(e));
    }
    finishInvite();
  }
  async function finishInvite() {
    history.replaceState(null, '', '/');
    inviteHandled = true;
    await loadMe();
    await loadHousehold();
  }

  // mode: 'register' (con un invito valido si è già entrati nella casa) oppure 'login'
  /** @param {'login' | 'register'} mode */
  async function onLoggedIn(mode) {
    await loadMe();
    if (inviteToken && (mode === 'register' || !invite?.valid)) {
      history.replaceState(null, '', '/');
      inviteHandled = true;
    }
    // con 'login' e un invito valido resta visibile la schermata "Entra nella casa"
    if (inviteHandled || !inviteToken) await loadHousehold();
  }

  const todoCount = $derived(app.list.filter((i) => i.status === 'todo').length);
  /** @param {number} n @param {string} one @param {string} many */
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  // la riga sotto il nome della casa: lo stato condiviso, sempre visibile
  const sync = $derived.by(() => {
    const waiting = app.pending ? plural(app.pending, 'modifica in attesa', 'modifiche in attesa') : '';
    if (!app.online || !app.live) return { ok: false, text: waiting ? `Non connesso · ${waiting}` : 'Non connesso' };
    return waiting ? { ok: false, text: waiting } : { ok: true, text: 'Aggiornata' };
  });
</script>


{#if app.loading}
  <div class="splash">Spesa</div>
{:else if !app.me}
  <Auth {invite} {inviteToken} onDone={onLoggedIn} />
{:else if inviteToken && !inviteHandled}
  <div class="invite-wrap">
    <div class="invite">
      <span class="badge"><Icon name="house" size={28} /></span>
      {#if invite?.error || !invite?.valid}
        <h1>Invito non valido</h1>
        <p class="muted">{invite?.error || 'Questo link è scaduto o è già stato usato.'}</p>
        <button class="btn block" onclick={finishInvite}>Vai alla mia casa</button>
      {:else}
        <h1>{invite.invitedBy} ti invita in <span class="hl">{invite.household}</span></h1>
        <p class="muted">Avrete la stessa lista della spesa e lo stesso storico, aggiornati su ogni telefono.</p>
        <button class="btn block" onclick={acceptInvite}>Entra nella casa</button>
        <button class="btn quiet block" onclick={finishInvite}>No, grazie</button>
      {/if}
    </div>
  </div>
{:else}
  <div class="shell">
    <header>
      <button class="house" onclick={() => (view = 'casa')}>
        <span class="house-name">{activeHousehold?.name ?? 'Nessuna casa'}</span>
        <!-- senza nessuna casa non c'è nulla da sincronizzare: niente stato (non è «Non connesso») -->
        {#if activeHousehold}<span class="sync" class:wait={!sync.ok}><span class="dot"></span>{sync.text}</span>{/if}
      </button>
      <button class="icon-btn" class:active={view === 'storico'} onclick={() => (view = 'storico')} aria-label="Storico">
        <Icon name="history" />
      </button>
      <button class="icon-btn" class:active={view === 'casa'} onclick={() => (view = 'casa')} aria-label="Casa">
        <Icon name="house" />
      </button>
      <button class="icon-btn" role="switch" aria-checked={theme.value === 'dark'} aria-label="Tema scuro" onclick={toggleTheme}>
        <Icon name={theme.value === 'dark' ? 'sun' : 'moon'} />
      </button>
    </header>

    <nav class="tabs" class:edge={view === 'storico' || view === 'casa'}>
      <button class:active={view === 'spesa'} onclick={() => (view = 'spesa')}>
        Spesa{#if todoCount}<span class="count">{todoCount}</span>{/if}
      </button>
      <button class:active={view === 'lista'} onclick={() => (view = 'lista')}>Lista</button>
    </nav>

    <main>
      {#if !activeHousehold && view !== 'casa'}
        <!-- senza nessuna casa (es. dopo aver lasciato l'unica): si va a crearne una -->
        <div class="empty">
          <Icon name="house" size={32} />Non fai parte di nessuna casa.
          <button class="btn quiet" onclick={() => (view = 'casa')}>Crea una casa</button>
        </div>
      {:else if view === 'spesa'}
        <Spesa goToList={() => (view = 'lista')} />
      {:else if view === 'lista'}
        <Lista />
      {:else if view === 'storico'}
        <Storico />
      {:else}
        <Casa />
      {/if}
    </main>
  </div>
{/if}

<!-- regione sempre presente: i lettori di schermo annunciano i messaggi -->
<div class="toast-region" role="status" aria-live="polite">
  {#if app.toast}
    <div class="toast">
      <span>{app.toast.msg}</span>
      {#if app.toast.action}
        {@const action = app.toast.action}
        <!-- l'azione va letta prima di chiudere il messaggio, che la cancella -->
        <button class="toast-action" onclick={() => { const { fn } = action; closeToast(); fn(); }}>{action.label}</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .splash { display: grid; place-items: center; height: 100dvh; font-size: 28px; font-weight: 600; color: var(--biro); }

  /* testata fissa: intestazione, schede e la barra della schermata restano in alto, scorre solo il contenuto */
  .shell { --head-h: calc(var(--safe-top) + 96px); --tabs-h: 64px; max-width: 640px; margin: 0 auto; min-height: 100dvh; display: flex; flex-direction: column; }
  /* l'intestazione è l'unico punto a quadretti: il foglietto */
  /* quadretti: alta sei quadretti; il nome poggia sulla terza riga, lo stato sulla quinta (un quadretto
     libero fra i due), i pulsanti occupano tre quadretti per lato */
  header {
    display: flex; align-items: stretch;
    position: sticky; top: 0; z-index: 6; background-color: var(--paper); background-image: var(--quadretti); background-size: 16px 16px; background-position: var(--gx) var(--safe-top);
    height: var(--head-h);
    padding: calc(var(--safe-top) + 16px) var(--gx) 16px;
  }
  .house { flex: 1; min-width: 0; display: grid; grid-template-rows: 32px 16px 16px; align-content: start; justify-items: start; text-align: left; }
  .house-name {
    max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font-size: var(--t-xl); font-weight: 600; letter-spacing: -0.01em;
    line-height: 32px; translate: 0 calc(16px - 0.3em);
  }
  .sync {
    display: inline-flex; align-items: center; gap: 8px; font-size: var(--t-xs); color: var(--pencil);
    grid-row: 3; height: 16px; line-height: 16px; translate: 0 calc(8px - 0.3em);
  }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--biro); flex: none; }
  /* in attesa o senza rete: il pallino diventa tratteggiato, lo stato si legge dalla forma */
  .sync.wait { color: var(--biro); font-weight: 500; }
  .sync.wait .dot { background: transparent; box-shadow: none; border: 1.5px dashed var(--biro); width: 10px; height: 10px; }
  .icon-btn { width: 48px; height: 48px; display: grid; place-items: center; border-radius: var(--r); color: var(--pencil); }
  .icon-btn.active { background: var(--biro-soft); color: var(--biro); }
  @media (hover: hover) { .icon-btn:hover { color: var(--biro); } }

  .tabs {
    display: grid; grid-template-columns: 1fr 1fr; gap: 16px;
    /* quadretti: due pulsanti larghi un numero intero di quadretti */
    grid-template-columns: round(down, calc((100% - 16px) / 2), 16px) 1fr;
    height: var(--tabs-h); padding: 0 var(--gx) 16px;
    position: sticky; top: var(--head-h); z-index: 5; background-color: var(--paper); background-image: var(--quadretti); background-size: 16px 16px; background-position: var(--gx) 0;
  }
  /* in Storico e Casa le schede sono l'ultima barra fissa: una riga la separa dal contenuto che scorre */
  .tabs.edge { box-shadow: inset 0 -1px var(--line); }
  .tabs button {
    display: flex; align-items: center; justify-content: center; gap: 8px;
    border-radius: var(--r); font-weight: 600; font-size: 16px; line-height: 16px; padding-top: calc(16px - 0.6em);
    background: var(--sheet); border: 1px solid var(--line); color: var(--pencil);
  }
  .tabs button.active { background: var(--biro); border-color: var(--biro); color: var(--on-biro); }
  .count { font-weight: 500; opacity: 0.8; }

  main { flex: 1; padding: 0 var(--gx) calc(32px + var(--safe-bottom)); }
  @media (min-width: 700px) {
    .shell { background-color: var(--paper); background-image: var(--quadretti); background-size: 16px 16px; background-position: 0 var(--safe-top); box-shadow: 0 0 0 1px var(--line), var(--shadow-float); }
  }

  .invite-wrap { min-height: 100dvh; display: grid; place-items: center; padding: 24px 16px; }
  .invite { max-width: 400px; width: 100%; display: flex; flex-direction: column; gap: 12px; text-align: center; }
  .badge { width: 56px; height: 56px; margin: 0 auto 8px; display: grid; place-items: center; border-radius: 50%; background: var(--biro-soft); color: var(--biro); }
  .invite h1 { font-size: var(--t-xl); font-weight: 500; }
  .hl { font-weight: 600; color: var(--biro); }
  .invite p { margin-bottom: 12px; }

  /* --toast-bottom lo mette Spesa.svelte quando c'è «Fine spesa»: l'avviso sale sopra il pulsante e la conferma */
  .toast-region { position: fixed; left: 0; right: 0; bottom: calc(var(--toast-bottom, 24px) + var(--safe-bottom)); z-index: 50; pointer-events: none; }
  .toast {
    margin: 0 auto; width: fit-content; max-width: calc(100% - 32px); pointer-events: auto;
    display: flex; align-items: center; gap: 16px;
    background: var(--ink); color: var(--paper); padding: 12px 16px; border-radius: var(--r);
    font-size: var(--t-sm); box-shadow: var(--shadow-float);
    animation: toast-in 200ms var(--ease);
  }
  @keyframes toast-in { from { opacity: 0; transform: translateY(8px); } }
  /* con un'azione (es. «Annulla») il pulsante resta alto 44px; il blu è quello leggibile sull'inchiostro */
  .toast:has(.toast-action) { padding-block: 0; padding-right: 0; }
  .toast-action { min-height: 44px; padding: 0 16px; color: var(--biro-on-ink); font-weight: 600; white-space: nowrap; }
</style>
