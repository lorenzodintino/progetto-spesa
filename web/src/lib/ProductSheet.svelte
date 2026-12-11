<script>
  // Pannello dal basso per creare o modificare un prodotto della casa.
  import { fly, fade } from 'svelte/transition';
  import { untrack } from 'svelte';
  import { app, api, refreshCatalog, refreshList, addProduct, toast, errorMessage, errorStatus } from './store.svelte.js';
  import Icon from './Icon.svelte';

  // product: prodotto da modificare (con id) oppure { name, category_id } per crearne uno nuovo
  /** @type {{ product: import('./types').ProductDraft, onclose: (saved: boolean) => void }} */
  let { product, onclose } = $props();

  const editing = untrack(() => !!product.id);
  let name = $state(untrack(() => product.name ?? ''));
  let icon = $state(untrack(() => (editing ? product.icon : '')));
  let categoryId = $state(untrack(() => product.category_id ?? null));
  let addToList = $state(true);
  let busy = $state(false);
  let error = $state('');
  /** @type {HTMLDivElement} */
  let sheetEl = $state(/** @type {any} */ (null));

  // Accessibilità: il focus resta nel pannello e alla chiusura torna dov'era. Entra sul nome solo
  // se è vuoto: con il nome già scritto va sul pannello, così sul telefono non si apre la tastiera
  // sopra reparti ed emoji
  const previousFocus = /** @type {HTMLElement | null} */ (document.activeElement);
  $effect(() => {
    if (sheetEl.contains(document.activeElement)) return;
    if (untrack(() => name)) sheetEl.focus();
    else sheetEl.querySelector(/** @type {'input'} */ ('input[name=nome]'))?.focus();
    return () => previousFocus?.focus?.();
  });
  /** @param {KeyboardEvent} e */
  function onkeydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); onclose(false); return; }
    if (e.key !== 'Tab') return;
    const items = /** @type {HTMLElement[]} */ ([...sheetEl.querySelectorAll('button:not([disabled]), input:not([disabled])')]);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  // emoji proposte: quelle usate nel reparto scelto, più alcune generiche
  const GENERIC = ['🛒', '📦', '🥫', '🧴', '🍽️', '🧃', '🍪', '🥗', '🧀', '🥩', '🐟', '🍎'];
  const suggestedIcons = $derived.by(() => {
    const fromCat = app.catalog.products.filter((p) => p.category_id === categoryId).map((p) => p.icon);
    return [...new Set([...fromCat, ...GENERIC])].slice(0, 18);
  });

  async function save() {
    error = '';
    if (!name.trim()) return (error = 'Scrivi il nome del prodotto');
    if (!categoryId) return (error = 'Scegli il reparto');
    busy = true;
    const body = { name, icon, category_id: categoryId };
    try {
      if (editing) {
        await api(`/products/${product.id}`, { method: 'PATCH', body });
        await Promise.all([refreshCatalog(), refreshList()]);
        toast('Prodotto modificato');
      } else {
        const r = await api('/products', { method: 'POST', body });
        await refreshCatalog();
        const p = app.catalog.products.find((x) => x.id === r.id);
        if (addToList && p) await addProduct(p);
        toast(r.existing ? `«${p?.name}» c'era già nel catalogo${addToList ? ': aggiunto alla lista' : ''}`
          : `${p?.name} creato${addToList ? ' e messo in lista' : ''}`);
      }
      onclose(true);
    } catch (e) {
      error = errorStatus(e) === 0 ? 'Serve la connessione per salvare il prodotto' : errorMessage(e);
    } finally {
      busy = false;
    }
  }

  async function remove() {
    if (!confirm(`Eliminare «${product.name}» dal catalogo della casa?\nVerrà tolto anche dalla lista; nello storico resta.`)) return;
    busy = true;
    try {
      await api(`/products/${product.id}`, { method: 'DELETE' });
      await Promise.all([refreshCatalog(), refreshList()]);
      toast(`${product.name} eliminato`);
      onclose(true);
    } catch (e) {
      error = errorStatus(e) === 0 ? 'Serve la connessione per eliminare il prodotto' : errorMessage(e);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:window {onkeydown} />

<div class="backdrop" transition:fade={{ duration: 150 }} onclick={() => onclose(false)} role="presentation"></div>
<div class="sheet" bind:this={sheetEl} tabindex="-1" transition:fly={{ y: 400, duration: 240, opacity: 1 }} role="dialog" aria-modal="true" aria-labelledby="sheet-title">
  <div class="handle"></div>
  <div class="top">
    <h2 id="sheet-title">{editing ? 'Modifica prodotto' : 'Nuovo prodotto'}</h2>
    <button class="close" onclick={() => onclose(false)} aria-label="Chiudi"><Icon name="x" /></button>
  </div>
  <div class="row">
    <input class="emoji-in" bind:value={icon} placeholder="🛒" aria-label="Emoji del prodotto" />
    <input name="nome" bind:value={name} placeholder="Nome del prodotto" aria-label="Nome del prodotto" maxlength="60" />
  </div>

  <p class="label">Reparto <span class="hint">serve a metterlo nel posto giusto in Spesa</span></p>
  <div class="chips">
    {#each app.catalog.categories as c (c.id)}
      <button class="chip" class:active={categoryId === c.id} aria-pressed={categoryId === c.id} onclick={() => (categoryId = c.id)}>
        <span>{c.icon}</span>{c.name}
      </button>
    {/each}
  </div>

  <p class="label">Emoji <span class="hint">oppure scrivine una nel riquadro in alto</span></p>
  <div class="icons">
    {#each suggestedIcons as e (e)}
      <button class="ic" class:active={icon === e} aria-pressed={icon === e} aria-label="Icona {e}" onclick={() => (icon = e)}>{e}</button>
    {/each}
  </div>

  {#if !editing}
    <label class="check"><input type="checkbox" bind:checked={addToList} /> Metti subito in lista</label>
  {/if}

  {#if error}<p class="error" role="alert">{error}</p>{/if}

  <div class="actions">
    <button class="btn quiet" onclick={() => onclose(false)}>Annulla</button>
    <button class="btn" disabled={busy} onclick={save}>{editing ? 'Salva' : 'Crea'}</button>
  </div>
  {#if editing}
    <button class="btn danger block remove" disabled={busy} onclick={remove}><Icon name="trash" size={18} />Elimina prodotto</button>
  {/if}
</div>

<style>
  .backdrop { position: fixed; inset: 0; background: rgb(16 20 28 / 0.45); z-index: 40; }
  .sheet {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 41; max-width: 640px; margin: 0 auto;
    background: var(--sheet); border-radius: 20px 20px 0 0; padding: 8px 16px calc(16px + var(--safe-bottom));
    max-height: 92dvh; overflow-y: auto; box-shadow: var(--shadow-float);
  }
  /* il pannello riceve il fuoco solo per farlo entrare nel dialogo: niente contorno attorno a tutto */
  .sheet:focus-visible { outline: none; }
  .handle { width: 40px; height: 4px; border-radius: 2px; background: var(--line); margin: 4px auto 8px; }
  .top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
  h2 { font-size: var(--t-lg); }
  .close { width: 40px; height: 40px; display: grid; place-items: center; border-radius: var(--r-sm); color: var(--pencil); margin-right: -8px; }
  .row { display: flex; gap: 8px; }
  .emoji-in { width: 56px; flex: none; text-align: center; font-size: 24px; padding: 0; }
  .label { font-weight: 500; font-size: var(--t-sm); margin: 24px 0 8px; display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: baseline; }
  .hint { color: var(--pencil); font-weight: 400; font-size: var(--t-xs); }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip {
    display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 12px;
    border-radius: var(--r); border: 1px solid var(--line); font-size: var(--t-sm); background: var(--sheet);
  }
  .chip.active { background: var(--biro); color: var(--on-biro); border-color: var(--biro); }
  .icons { display: flex; flex-wrap: wrap; gap: 8px; }
  .ic { width: 44px; height: 44px; border-radius: var(--r); font-size: 24px; border: 1px solid var(--line); }
  .ic.active { border-color: var(--biro); box-shadow: inset 0 0 0 1px var(--biro); background: var(--biro-soft); }
  .check { display: flex; align-items: center; gap: 12px; margin: 24px 0 0; font-weight: 500; min-height: 44px; }
  .check input { width: 22px; height: 22px; min-height: 0; accent-color: var(--biro); }
  .error { color: var(--redpen); font-size: var(--t-sm); margin: 12px 0 0; }
  .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 24px; }
  .remove { margin-top: 32px; }
</style>
