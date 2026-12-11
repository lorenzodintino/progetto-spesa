<script>
  import { app, api, toast, errorMessage, errorStatus, loadMe, loadHousehold, switchHousehold, stopSync, flushPending, clearLocalData } from './store.svelte.js';
  import Icon from './Icon.svelte';

  // questa schermata si vede solo con l'accesso fatto
  const me = $derived(/** @type {import('./types').Me} */ (app.me));
  const active = $derived(me.households.find((h) => h.id === me.activeHouseholdId));

  let inviteUrl = $state('');
  let newName = $state('');
  /** @type {string | null} */
  let rename = $state(null);
  let busy = $state(false);

  // Esegue un'azione mostrando l'errore all'utente (offline, server, ecc.)
  /** @param {() => Promise<void>} fn */
  async function run(fn) {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      toast(errorStatus(e) === 0 ? 'Serve la connessione per questa operazione' : errorMessage(e));
    } finally {
      busy = false;
    }
  }

  const createInvite = () => run(async () => {
    const { token } = await api('/invites', { method: 'POST' });
    inviteUrl = `${location.origin}/invito/${token}`;
    if (navigator.share) {
      await navigator.share({ title: `Unisciti a ${active?.name}`, text: 'Entra nella mia casa su Spesa per condividere la lista:', url: inviteUrl }).catch(() => {});
    }
  });

  async function copy() {
    try { await navigator.clipboard.writeText(inviteUrl); toast('Link copiato'); }
    catch { toast('Copia il link a mano'); }
  }

  /** @param {SubmitEvent} e */
  const createHousehold = (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    return run(async () => {
      await api('/households', { method: 'POST', body: { name: newName } });
      newName = '';
      await loadMe();
      await loadHousehold();
      toast('Casa creata');
    });
  };

  /** @param {SubmitEvent} e */
  const saveRename = (e) => {
    e.preventDefault();
    return run(async () => {
      await api('/households/current', { method: 'PATCH', body: { name: rename } });
      rename = null;
      await loadMe();
    });
  };

  /** @param {import('./types').Household} h */
  const switchTo = (h) => run(async () => {
    await switchHousehold(h.id);
    toast(`Ora sei in ${h.name}`);
  });

  const leave = () => {
    if (!active) return;
    const alone = active.members.length === 1;
    if (!confirm(alone ? `Sei l'unico membro: "${active.name}" verrà eliminata con lista e storico. Continuare?` : `Uscire da "${active.name}"?`)) return;
    return run(async () => {
      await api('/households/current/leave', { method: 'POST' });
      await loadMe();
      await loadHousehold();
    });
  };

  /** @param {import('./types').Member} m */
  const removeMember = (m) => {
    if (!active || !confirm(`Rimuovere ${m.name} da "${active.name}"? Non vedrà più la lista né lo storico di questa casa.`)) return;
    return run(async () => {
      await api(`/households/current/members/${m.id}`, { method: 'DELETE' });
      await loadMe();
      toast(`${m.name} rimosso`);
    });
  };

  async function logout() {
    // prima prova a inviare le modifiche fatte offline; se restano, chiedi
    await flushPending().catch(() => {});
    if (app.pending && !confirm(`${app.pending} modific${app.pending === 1 ? 'a non è ancora stata sincronizzata e andrà persa' : 'he non sono ancora state sincronizzate e andranno perse'}. Uscire comunque?`)) return;
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    stopSync();
    clearLocalData();
    location.href = '/';
  }
</script>

{#if active}
<section class="block">
  {#if rename !== null}
    <form class="row" onsubmit={saveRename}>
      <input bind:value={rename} maxlength="60" aria-label="Nome della casa" />
      <button class="btn" disabled={busy || !rename?.trim()}>Salva</button>
    </form>
  {:else}
    <div class="namerow">
      <span class="muted">Nome</span>
      <span class="hname">{active.name}</span>
      <button class="link" onclick={() => (rename = active.name)}>Rinomina</button>
    </div>
  {/if}

  <h2 class="heading">Membri <span class="count">{active.members.length}</span></h2>
  <ul class="members">
    {#each active.members as m (m.id)}
      <li>
        <span class="initial" aria-hidden="true">{m.name.slice(0, 1).toUpperCase()}</span>
        <span class="mname">{m.name}{#if m.id === me.user.id}<span class="muted you">· tu</span>{/if}</span>
        {#if m.id !== me.user.id}
          <button class="remove" onclick={() => removeMember(m)} aria-label="Rimuovi {m.name}"><Icon name="x" size={18} /></button>
        {/if}
      </li>
    {/each}
  </ul>

  <button class="btn block invite-btn" disabled={busy} onclick={createInvite}><Icon name="invite" />Invita qualcuno</button>
  {#if inviteUrl}
    <div class="invite">
      <input readonly value={inviteUrl} aria-label="Link d'invito" onfocus={(e) => e.currentTarget.select()} />
      <button class="btn ghost" onclick={copy}><Icon name="copy" size={18} />Copia</button>
    </div>
    <p class="note">Il link vale 7 giorni e si può usare una volta sola.</p>
  {/if}
</section>
{:else}
  <!-- senza nessuna casa (es. dopo aver lasciato l'unica) se ne crea una qui sotto -->
  <div class="empty"><Icon name="house" size={32} />Non fai parte di nessuna casa.<br />Creane una qui sotto.</div>
{/if}

{#if me.households.length > (active ? 1 : 0)}
  <h2 class="heading">Le tue case</h2>
  <div class="houses">
    {#each me.households as h (h.id)}
      {@const current = h.id === me.activeHouseholdId}
      <button class="house" class:current aria-current={current} disabled={busy} onclick={() => switchTo(h)}>
        <span class="hname">{h.name}</span>
        <span class="muted small">{h.members.length} membr{h.members.length === 1 ? 'o' : 'i'}</span>
        <span class="tick">{#if current}<Icon name="check" size={18} />{/if}</span>
      </button>
    {/each}
  </div>
{/if}

<h2 class="heading">Nuova casa</h2>
<form class="row" onsubmit={createHousehold}>
  <input bind:value={newName} placeholder="Es. Casa al mare" maxlength="60" aria-label="Nome della nuova casa" />
  <button class="btn" disabled={busy || !newName.trim()}>Crea</button>
</form>

<h2 class="heading">Account</h2>
<div class="account">
  <p class="who"><span class="uname">{me.user.name}</span><span class="muted small">{me.user.email}</span></p>
  <button class="btn quiet" onclick={logout}><Icon name="logout" size={18} />Esci</button>
</div>

<!-- l'azione che cancella sta da sola, lontana dalle altre -->
{#if active}
<section class="leave">
  <p class="muted small">
    {active.members.length === 1
      ? `Sei l'unico membro: lasciando "${active.name}" la casa viene eliminata con lista e storico.`
      : `Non vedrai più la lista e lo storico di "${active.name}".`}
  </p>
  <button class="btn danger block" disabled={busy} onclick={leave}><Icon name="door" size={18} />Lascia la casa</button>
</section>
{/if}

<style>
  /* quadretti: righe alte tre quadretti con le scritte sulla riga in basso, pulsanti larghi un numero intero di quadretti */
  .block { margin-top: 32px; }
  .row { display: flex; gap: 16px; align-items: center; margin-top: 16px; }
  .block > .row:first-child { margin-top: 0; }
  .row .btn { width: 96px; }
  .namerow { display: grid; grid-template-columns: auto 1fr auto; grid-template-rows: 16px auto 16px; column-gap: 16px; box-shadow: inset 0 1px var(--line), inset 0 -1px var(--line); }
  .namerow > * { grid-row: 2; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .namerow .hname { min-width: 0; font-weight: 500; overflow-wrap: anywhere; }
  .link { grid-row: 1 / span 2; height: 48px; padding: 16px 0 0; color: var(--biro); font-weight: 500; font-size: var(--t-sm); }

  /* i titoli non poggiano sulla linea dell'elenco: un quadretto libero in mezzo */
  .members, .houses, .account { margin-top: 16px; }
  .members { list-style: none; padding: 0; box-shadow: inset 0 1px var(--line); }
  .members li { display: grid; grid-template-columns: 48px 1fr 48px; grid-template-rows: 16px 32px 16px; box-shadow: inset 0 -1px var(--line); }
  .initial {
    grid-row: 2; width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center;
    background: var(--biro-soft); color: var(--biro); font-weight: 600; font-size: var(--t-sm);
  }
  .mname { grid-row: 2; min-width: 0; font-weight: 500; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .you { margin-left: 4px; font-weight: 400; }
  .remove { grid-row: 1 / span 2; grid-column: 3; width: 48px; height: 48px; display: grid; place-items: end center; border-radius: var(--r-sm); color: var(--pencil); }
  .remove :global(.icon) { width: 16px; height: 16px; }
  @media (hover: hover) { .remove:hover { color: var(--redpen); background: var(--redpen-soft); } }

  .invite-btn { margin-top: 32px; }
  .invite { display: flex; gap: 16px; margin-top: 16px; }
  .invite .btn { width: 112px; }
  .invite input { font-size: var(--t-sm); color: var(--pencil); }
  .note { color: var(--pencil); font-size: var(--t-xs); margin-top: 16px; line-height: 16px; translate: 0 calc(8px - 0.3em); }

  .houses { box-shadow: inset 0 1px var(--line); }
  .house { width: 100%; display: grid; grid-template-columns: 1fr auto 48px; grid-template-rows: 16px 32px 16px; column-gap: 16px; text-align: left; box-shadow: inset 0 -1px var(--line); }
  .house > * { grid-row: 2; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .house .hname { font-weight: 500; }
  .house.current .hname { color: var(--biro); }
  .tick { width: 48px; display: grid; place-items: center; color: var(--biro); }

  .account { display: grid; grid-template-columns: 1fr auto; grid-template-rows: 16px 32px 16px 16px; box-shadow: inset 0 1px var(--line), inset 0 -1px var(--line); }
  .who { grid-row: 2 / span 2; min-width: 0; display: grid; grid-template-rows: 32px 16px; }
  .uname { font-weight: 500; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .who .small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 16px; translate: 0 calc(8px - 0.3em); }
  .account .btn { grid-row: 2 / span 2; }

  .leave { margin-top: 48px; padding-top: 31px; border-top: 1px dashed var(--line); display: flex; flex-direction: column; gap: 32px; }
  .leave p { line-height: 16px; translate: 0 calc(8px - 0.3em); }
</style>
