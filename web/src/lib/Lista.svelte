<script>
  import { slide } from 'svelte/transition';
  import { app, addProduct, removeWithUndo, typeQuantity } from './store.svelte.js';
  import { groupByCategory } from './group.js';
  import ProductSheet from './ProductSheet.svelte';
  import Icon from './Icon.svelte';
  import Strike from './Strike.svelte';

  let query = $state('');
  /** @type {number | null} */
  let openCategory = $state(null);
  /** @typedef {import('./types').Product} Product */
  /** @type {import('./types').ProductDraft | null} prodotto da creare/modificare nel pannello */
  let sheet = $state(null);

  /** @param {string} s */
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

  const inList = $derived(new Map(app.list.map((i) => [i.product_id, i])));
  const listGroups = $derived(groupByCategory(app.list));
  const results = $derived.by(() => {
    const n = norm(query);
    if (!n) return [];
    // 0 = il nome inizia con la ricerca, 1 = una parola inizia con la ricerca, 2 = a metà parola
    /** @param {string} name */
    const rank = (name) => {
      const x = norm(name);
      if (x.startsWith(n)) return 0;
      if (x.split(/[\s']+/).some((/** @type {string} */ w) => w.startsWith(n))) return 1;
      return x.includes(n) ? 2 : -1;
    };
    return app.catalog.products
      .map((p) => ({ p, r: rank(p.name) }))
      .filter((x) => x.r >= 0)
      .sort((a, b) => a.r - b.r || a.p.name.length - b.p.name.length || a.p.name.localeCompare(b.p.name, 'it'))
      .slice(0, 30)
      .map((x) => x.p);
  });
  const exactMatch = $derived(app.catalog.products.some((p) => norm(p.name) === norm(query)));
  const productsByCategory = $derived.by(() => {
    /** @type {Map<number, Product[]>} */
    const m = new Map();
    for (const p of app.catalog.products) {
      if (!m.has(p.category_id)) m.set(p.category_id, []);
      m.get(p.category_id)?.push(p);
    }
    return m;
  });

  /** @param {Product} p */
  function tap(p) {
    const item = inList.get(p.id);
    if (item && item.status === 'todo') {
      removeWithUndo(item);
    } else {
      addProduct(p);
      if (navigator.vibrate) navigator.vibrate(10);
    }
  }

  /** @param {Product} p */
  function addFromSearch(p) {
    if (inList.get(p.id)?.status !== 'todo') addProduct(p);
    query = '';
  }

  function startCustom() {
    sheet = { name: query.trim(), category_id: null };
  }

  /** @param {boolean} saved */
  function closeSheet(saved) {
    if (saved && !sheet?.id) query = '';
    sheet = null;
  }

  /** @param {number} d */
  const daysLabel = (d) => (d === 1 ? 'ieri' : `${d} giorni fa`);
  // chi ha aggiunto il prodotto si vede solo se non sei tu: le righe restano leggere
  /** @param {import('./types').ListItem} item */
  const addedBy = (item) => (item.added_by && item.added_by !== app.me?.user?.name ? item.added_by : '');
</script>


{#snippet tile(/** @type {Product} */ p, /** @type {() => void} */ onclick)}
  {@const on = inList.get(p.id)?.status === 'todo'}
  <div class="tile-wrap">
    <button class="tile" class:on aria-pressed={on} {onclick}>
      <span class="emoji">{p.icon}</span><span class="label">{p.name}</span>
      {#if on}<span class="tick"><Icon name="check" size={14} /></span>{/if}
    </button>
    {#if p.custom}
      <button class="edit" onclick={() => (sheet = p)} aria-label="Modifica {p.name}"><Icon name="pencil" size={16} /></button>
    {/if}
  </div>
{/snippet}

{#if sheet}
  <!-- key: un pannello nuovo per ogni prodotto, anche se il precedente sta ancora chiudendosi -->
  {#key sheet}
    <ProductSheet product={sheet} onclose={closeSheet} />
  {/key}
{/if}

<div class="search">
  <span class="lens"><Icon name="search" /></span>
  <input type="search" placeholder="Cerca o scrivi un prodotto" aria-label="Cerca o scrivi un prodotto" bind:value={query} enterkeyhint="done"
    onkeydown={(e) => { if (e.key === 'Enter' && results[0]) addFromSearch(results[0]); else if (e.key === 'Enter' && query.trim()) startCustom(); }} />
  {#if query}<button class="clear" onclick={() => (query = '')} aria-label="Cancella la ricerca"><Icon name="x" /></button>{/if}
</div>

{#if query.trim()}
  <div class="grid results">
    {#each results as p (p.id)}
      {@render tile(p, () => addFromSearch(p))}
    {/each}
  </div>
  {#if !exactMatch}
    <button class="btn ghost block create" onclick={startCustom}><Icon name="plus" />Crea «{query.trim()}»</button>
  {/if}
{:else}
  {#if app.suggestions.length}
    <h2 class="heading">Potrebbe servirti</h2>
    <div class="suggestions">
      {#each app.suggestions as s (s.id)}
        <button class="sugg" class:due={s.due} onclick={() => addProduct(s)}>
          <span class="emoji">{s.icon}</span>
          <span class="sname">{s.name}</span>
          <span class="why">{#if s.due}ogni ~{s.avgInterval} gg{:else}{s.times} {s.times === 1 ? 'volta' : 'volte'}{/if}</span>
          <span class="why when">{daysLabel(s.daysSince)}</span>
        </button>
      {/each}
    </div>
  {/if}

  <h2 class="heading">In lista <span class="count">{app.list.length}</span></h2>
  {#if !app.list.length}
    <p class="hint">Tocca i prodotti del catalogo qui sotto o cercali per aggiungerli.</p>
  {/if}
  {#each listGroups as g (g.id)}
    <h3 class="dept"><span class="demoji">{g.icon}</span>{g.name}</h3>
    <ul class="list">
      {#each g.items as item (item.id)}
        {@const by = addedBy(item)}
        <li transition:slide={{ duration: 150 }} class:taken={item.status === 'taken'}>
          <span class="emoji">{item.icon}</span>
          <span class="lname">
            <span class="txt">{item.name}{#if item.status === 'taken'}<Strike seed={item.id} still />{/if}</span>
            {#if by}<span class="meta">aggiunto da {by}</span>{/if}
          </span>
          <input class="qty" value={item.quantity} maxlength="40"
            oninput={(e) => typeQuantity(item, e.currentTarget.value)} aria-label="Quantità di {item.name}" />
          <button class="del" onclick={() => removeWithUndo(item)} aria-label="Togli {item.name} dalla lista"><Icon name="x" /></button>
        </li>
      {/each}
    </ul>
  {/each}

  <h2 class="heading">Catalogo</h2>
  <div class="cats">
    {#each app.catalog.categories as c (c.id)}
      {@const products = productsByCategory.get(c.id) ?? []}
      {@const picked = products.filter((p) => inList.get(p.id)?.status === 'todo').length}
      {@const open = openCategory === c.id}
      <div class="cat">
        <button class="cat-head" aria-expanded={open} onclick={() => (openCategory = open ? null : c.id)}>
          <span class="emoji">{c.icon}</span>
          <span class="cname">{c.name}</span>
          {#if picked}<span class="picked">{picked} in lista</span>{/if}
          <span class="chev" class:open><Icon name="chevron" /></span>
        </button>
        {#if open}
          <div class="grid" transition:slide={{ duration: 180 }}>
            {#each products as p (p.id)}
              {@render tile(p, () => tap(p))}
            {/each}
            <button class="tile new" onclick={() => (sheet = { name: '', category_id: c.id })}>
              <span class="emoji"><Icon name="plus" size={24} /></span><span class="label">Nuovo prodotto</span>
            </button>
          </div>
        {/if}
      </div>
    {/each}
  </div>
{/if}

<style>
  .search { position: sticky; top: calc(var(--head-h) + var(--tabs-h)); z-index: 4; box-shadow: inset 0 -1px var(--line); background-color: var(--paper); background-image: var(--quadretti); background-size: 16px 16px; padding-bottom: 16px; }
  .search input { padding-left: 48px; padding-right: 48px; }
  .lens { position: absolute; left: 14px; top: 14px; color: var(--hint); pointer-events: none; }
  .clear { position: absolute; right: 0; top: 0; width: 48px; height: 48px; display: grid; place-items: center; color: var(--pencil); border-radius: var(--r-sm); }

  /* quadretti: schede larghe e alte sei quadretti, a un quadretto l'una dall'altra */
  .grid { display: grid; grid-template-columns: repeat(auto-fill, 96px); gap: 16px; padding: 0 0 16px; }
  .results { padding: 0; }
  .create { margin-top: 16px; }
  .tile-wrap { position: relative; display: grid; }
  .tile {
    position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px;
    height: 96px; padding: 12px 4px 8px; border-radius: var(--r); background: var(--sheet); border: 1px solid var(--line);
  }
  .tile .emoji { font-size: 28px; line-height: 1.2; }
  .tile .label { font-size: var(--t-xs); line-height: 1.2; text-align: center; }
  .tile.on { border-color: var(--biro); background: var(--biro-soft); box-shadow: inset 0 0 0 1px var(--biro); }
  .tick { position: absolute; top: 4px; right: 4px; width: 20px; height: 20px; display: grid; place-items: center; border-radius: 50%; background: var(--biro); color: var(--on-biro); }
  .tick :global(.icon) { stroke-width: 2.5; }
  .tile.new { border-style: dashed; color: var(--biro); font-weight: 500; }
  .tile.new .emoji { display: grid; place-items: center; height: 34px; }
  .edit { position: absolute; top: 2px; left: 2px; width: 32px; height: 32px; display: grid; place-items: center; border-radius: var(--r-sm); color: var(--pencil); }
  @media (hover: hover) { .tile:hover:not(.on) { border-color: var(--biro); } .edit:hover { color: var(--biro); } }

  .suggestions { display: flex; gap: 16px; overflow-x: auto; margin: 16px calc(-1 * var(--gx)) 0; padding: 0 var(--gx); scroll-snap-type: x mandatory; scroll-padding: var(--gx); scrollbar-width: none; }
  .sugg {
    flex: none; width: 128px; height: 128px; display: grid; grid-template-rows: 16px 32px 32px 16px 16px; justify-items: center;
    padding: 0 8px; border-radius: var(--r); background: var(--sheet); border: 1px solid var(--line); scroll-snap-align: start;
  }
  .sugg.due { border-color: var(--biro); box-shadow: inset 0 0 0 1px var(--biro); }
  .sugg .emoji { grid-row: 2; font-size: 28px; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .sname { grid-row: 3; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--t-sm); font-weight: 500; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  /* due righe piccole, una per quadretto: il ritmo e l'ultima volta. Non escono mai dalla card */
  .why { grid-row: 4; max-width: 100%; overflow: hidden; text-overflow: ellipsis; font-size: var(--t-xs); color: var(--pencil); white-space: nowrap; line-height: 16px; translate: 0 calc(8px - 0.3em); }
  .why.when { grid-row: 5; }
  .sugg.due .why { color: var(--biro); }

  .hint { color: var(--pencil); font-size: var(--t-sm); margin-top: 16px; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .dept { display: flex; align-items: center; gap: 8px; font-size: var(--t-xs); font-weight: 500; color: var(--pencil); margin: 32px 0 0; height: 16px; line-height: 16px; translate: 0 calc(8px - 0.3em); }
  .demoji { font-size: 15px; }
  .list { list-style: none; margin: 0; padding: 0; }
  /* quadretti: righe alte quattro quadretti (cinque con «aggiunto da»), con un quadretto vuoto sopra e sotto */
  .list li { display: grid; grid-template-columns: 48px 1fr 80px 48px; grid-template-rows: 16px auto 16px; box-shadow: inset 0 -1px var(--line); }
  .list .emoji { grid-row: 2; font-size: 24px; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .lname { grid-row: 2; min-width: 0; font-weight: 500; line-height: 32px; }
  .txt { position: relative; display: inline-block; translate: 0 calc(16px - 0.3em); }
  .meta { display: block; font-size: var(--t-xs); color: var(--pencil); font-weight: 400; line-height: 16px; translate: 0 calc(8px - 0.3em); }
  li.taken .txt { color: var(--pencil); }
  li.taken .emoji { opacity: 0.45; }
  /* la quantità si scrive su una riga sottile, come sul foglietto: niente testo finché è vuota */
  .qty {
    grid-row: 2; align-self: start; width: 80px; height: 32px; padding: 16px 4px 0; line-height: 16px; text-align: center; font-size: 16px; font-weight: 600; color: var(--biro);
    border: 0; border-bottom: 1.5px solid var(--line); border-radius: 0; background: transparent; font-variant-numeric: tabular-nums;
  }
  .qty:focus { border-bottom-color: var(--biro); box-shadow: none; }
  /* la X è grande un quadretto e poggia sulla riga, come le lettere */
  .del { grid-row: 1 / span 2; justify-self: end; width: 48px; height: 48px; display: grid; place-items: end center; color: var(--pencil); border-radius: var(--r-sm); }
  .del :global(.icon) { width: 16px; height: 16px; }
  @media (hover: hover) { .del:hover { color: var(--redpen); background: var(--redpen-soft); } }

  .cats { margin-top: 16px; box-shadow: inset 0 1px var(--line); }
  .cat { box-shadow: inset 0 -1px var(--line); }
  .cat-head { width: 100%; display: grid; grid-template-columns: 48px 1fr auto 48px; grid-template-rows: 16px 32px 16px; text-align: left; }
  .cat-head .emoji { grid-row: 2; font-size: 22px; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .cname { grid-row: 2; font-weight: 500; min-width: 0; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .picked { grid-row: 2; font-size: var(--t-xs); color: var(--biro); font-weight: 500; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .chev { grid-row: 2; justify-self: center; align-self: end; width: 16px; height: 16px; color: var(--hint); display: grid; transition: transform 180ms var(--ease); }
  .chev :global(.icon) { width: 16px; height: 16px; }
  .chev.open { transform: rotate(90deg); }
</style>
