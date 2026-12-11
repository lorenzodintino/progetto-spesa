<script>
  import { app, refreshHistory, addProduct } from './store.svelte.js';
  import Icon from './Icon.svelte';

  refreshHistory();

  const fmt = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  /** @param {string | number | Date} d */
  const dayKey = (d) => new Date(d).toLocaleDateString('sv'); // YYYY-MM-DD locale

  const days = $derived.by(() => {
    const m = new Map();
    for (const h of app.history) {
      const k = dayKey(h.purchased_at);
      if (!m.has(k)) m.set(k, { key: k, date: new Date(h.purchased_at), items: [], by: new Set() });
      m.get(k).items.push(h);
      if (h.purchased_by) m.get(k).by.add(h.purchased_by);
    }
    return [...m.values()];
  });

  const inList = $derived(new Set(app.list.filter((i) => i.status === 'todo').map((i) => i.product_id)));

  /** @param {Date} d */
  function label(d) {
    const today = dayKey(new Date());
    const yesterday = dayKey(Date.now() - 864e5);
    const k = dayKey(d);
    return k === today ? 'Oggi' : k === yesterday ? 'Ieri' : fmt.format(d);
  }
</script>

{#if !app.history.length}
  <div class="empty"><Icon name="history" size={32} />Lo storico è vuoto.<br />Quando chiudi una spesa, i prodotti presi finiscono qui.</div>
{:else}
  <p class="intro">Tocca un prodotto per rimetterlo in lista.</p>
{/if}

{#each days as d (d.key)}
  <h2 class="heading">
    <span class="day">{label(d.date)}</span>
    <span class="count">{d.items.length} prodott{d.items.length === 1 ? 'o' : 'i'}{d.by.size ? ` · ${[...d.by].join(', ')}` : ''}</span>
  </h2>
  <div class="chips">
    {#each d.items as h (h.id)}
      {@const added = inList.has(h.product_id)}
      <button class="chip" class:added aria-pressed={added} onclick={() => !added && addProduct({ id: h.product_id, name: h.name, icon: h.icon })}>
        <span class="emoji">{h.icon}</span>{h.name}{#if h.quantity}<span class="q">{h.quantity}</span>{/if}
        {#if added}<Icon name="check" size={16} />{/if}
      </button>
    {/each}
  </div>
{/each}

<style>
  /* quadretti: scritte sulle righe, schede alte due quadretti a un quadretto l'una dall'altra */
  .intro { color: var(--pencil); font-size: var(--t-sm); margin-top: 16px; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .day { color: var(--ink); font-size: var(--t-md); font-weight: 600; }
  .day::first-letter { text-transform: uppercase; }
  .chips { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 16px; }
  .chip {
    display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px;
    border-radius: var(--r); background: var(--sheet); border: 1px solid var(--line); font-size: var(--t-sm);
  }
  .emoji { font-size: 18px; }
  .q { color: var(--pencil); font-variant-numeric: tabular-nums; }
  .chip.added { background: var(--biro-soft); border-color: transparent; color: var(--biro); }
  .chip.added .q { color: var(--biro); }
  @media (hover: hover) { .chip:not(.added):hover { border-color: var(--biro); } }
</style>
