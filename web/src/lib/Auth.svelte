<script>
  import { untrack } from 'svelte';
  import { api, errorMessage } from './store.svelte.js';

  /** @type {{ invite: import('./types').Invite | null, inviteToken: string | null, onDone: (mode: 'login' | 'register') => Promise<void> }} */
  let { invite, inviteToken, onDone } = $props();

  // con un invito di solito si arriva senza account: parti da "Registrati"
  let mode = $state(/** @type {'login' | 'register'} */ (untrack(() => (inviteToken ? 'register' : 'login'))));
  let name = $state('');
  let email = $state('');
  let password = $state('');
  let error = $state('');
  let busy = $state(false);

  /** @param {SubmitEvent} e */
  async function submit(e) {
    e.preventDefault();
    error = '';
    busy = true;
    try {
      if (mode === 'login') {
        await api('/auth/login', { method: 'POST', body: { email, password } });
      } else {
        await api('/auth/register', {
          method: 'POST',
          body: { name, email, password, invite: invite?.valid ? inviteToken : undefined },
        });
      }
      await onDone(mode);
    } catch (err) {
      error = errorMessage(err);
    } finally {
      busy = false;
    }
  }
</script>

<div class="wrap">
  <div class="brand">
    <h1>Spesa</h1>
    <p class="tagline">La lista della spesa di casa, uguale su ogni telefono.</p>
  </div>

  {#if invite?.valid}
    <p class="invite">
      <strong>{invite.invitedBy}</strong> ti ha invitato in <strong>{invite.household}</strong>.
      {mode === 'register' ? 'Crea un account per entrare.' : 'Accedi per entrare.'}
    </p>
  {/if}

  <form onsubmit={submit}>
    <div class="switch" role="tablist">
      <button type="button" role="tab" aria-selected={mode === 'login'} class:active={mode === 'login'} onclick={() => (mode = 'login')}>Accedi</button>
      <button type="button" role="tab" aria-selected={mode === 'register'} class:active={mode === 'register'} onclick={() => (mode = 'register')}>Registrati</button>
    </div>

    {#if mode === 'register'}
      <label>Nome<input bind:value={name} autocomplete="given-name" required /></label>
    {/if}
    <label>Email<input type="email" bind:value={email} autocomplete="email" required /></label>
    <label>Password
      <input type="password" bind:value={password} minlength={mode === 'register' ? 8 : undefined}
        autocomplete={mode === 'login' ? 'current-password' : 'new-password'} required />
    </label>
    {#if mode === 'register'}
      <p class="note">Almeno 8 caratteri. {invite?.valid ? `Entrerai in ${invite.household}.` : 'Verrà creata anche la tua casa.'}</p>
    {/if}

    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <button class="btn block" disabled={busy}>{mode === 'login' ? 'Entra' : 'Crea account'}</button>
  </form>
</div>

<style>
  .wrap { max-width: 420px; margin: 0 auto; padding: calc(var(--safe-top) + 48px) 16px 40px; }
  /* il foglietto: un quadrato di carta a quadretti con il nome scritto sopra */
  .brand {
    padding: 32px 24px 28px; margin-bottom: 24px; border-radius: var(--r-lg);
    background-color: var(--sheet);
    background-image: linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px);
    background-size: 16px 16px; border: 1px solid var(--grid);
  }
  h1 { font-size: 40px; font-weight: 600; letter-spacing: -0.02em; color: var(--biro); line-height: 1.1; }
  .tagline { margin-top: 8px; color: var(--pencil); max-width: 26ch; }
  .invite { padding: 12px 16px; margin-bottom: 16px; background: var(--biro-soft); border-radius: var(--r); line-height: 1.5; }
  form { display: flex; flex-direction: column; gap: 16px; }
  label { display: flex; flex-direction: column; gap: 8px; font-weight: 500; font-size: var(--t-sm); }
  .switch { display: grid; grid-template-columns: 1fr 1fr; height: 48px; border-bottom: 1px solid var(--line); margin-bottom: 4px; }
  .switch button { font-weight: 500; color: var(--pencil); box-shadow: inset 0 -2px 0 transparent; }
  .switch button.active { color: var(--ink); box-shadow: inset 0 -2px 0 var(--biro); }
  .note { color: var(--pencil); font-size: var(--t-xs); margin-top: -8px; }
  .error { color: var(--redpen); font-size: var(--t-sm); }
  .btn { margin-top: 8px; }
</style>
